import type { Auth } from 'firebase-admin/auth';
import { Firestore, QuerySnapshot, Timestamp } from 'firebase-admin/firestore';

import {
  MEMBERSHIP_READ_BOUND,
  PendingInvite,
  Stamp,
  hasSeat,
  isHouseholdId,
  millisOf,
  nextInviteQuota,
  nextMailCharge,
  sameStamp,
  stampOf,
} from './household-invite';
import {
  HouseholdInviteDeps,
  InviteLog,
  InviteMailMessage,
  timerDeadline,
} from './household-invite-handler';

export interface HouseholdInviteAdminWiring {
  firestore: Firestore;
  auth: Pick<Auth, 'getUserByEmail'>;
  /** The transport with its sender and SMTP secrets already bound. */
  sendMail(mail: InviteMailMessage): Promise<void>;
  log: InviteLog;
}

/**
 * The Admin SDK behind the invite handler. Every decision is made in
 * ./household-invite; each dep here reads or writes, and holds only the
 * shape guards a stored value needs before a decision may trust it: a
 * household's createdAt must be a real Timestamp, and an index entry's id a
 * possible household id. The createdAt is written back into the invite and
 * compared by the join rule, which a look-alike map never matches. It reads
 * no further than the bounds set there (MEMBERSHIP_READ_BOUND). The handles
 * come in as arguments so a test can record how each write is made, which the
 * handler's own fakes never see.
 */
export function householdInviteAdminDeps({
  firestore,
  auth,
  sendMail,
  log,
}: HouseholdInviteAdminWiring): HouseholdInviteDeps {
  const membersOf = (householdId: string) =>
    firestore.collection(`households/${householdId}/members`);
  const invitesTo = (householdId: string) =>
    firestore.collection('householdInvites').where('householdId', '==', householdId);
  const liveMemberCount = (members: QuerySnapshot, createdAt: Stamp) =>
    members.docs.filter(member => sameStamp(stampOf(member.get('since')), createdAt)).length;
  const pendingOf = (invites: QuerySnapshot): PendingInvite[] =>
    invites.docs.map(invite => ({
      inviteeUid: String(invite.get('inviteeUid')),
      expiresAt: millisOf(invite.get('expiresAt')) ?? 0,
      householdCreatedAt: stampOf(invite.get('householdCreatedAt')),
    }));

  return {
    now: () => Date.now(),

    getHousehold: async householdId => {
      const snapshot = await firestore.doc(`households/${householdId}`).get();
      const ownerId: unknown = snapshot.get('ownerId');
      const name: unknown = snapshot.get('name');
      const createdAt: unknown = snapshot.get('createdAt');
      if (typeof ownerId !== 'string' || typeof name !== 'string') return null;
      if (!(createdAt instanceof Timestamp)) return null;
      return { ownerId, name, createdAt };
    },

    bumpInviterQuota: (inviterUid, now) =>
      firestore.runTransaction(async transaction => {
        const ref = firestore.doc(`inviteQuotas/${inviterUid}`);
        const verdict = nextInviteQuota((await transaction.get(ref)).data(), now);
        if (verdict.allowed) transaction.set(ref, verdict.next, { merge: true });
        return verdict.allowed;
      }),

    getUserByEmail: async email => {
      try {
        const user = await auth.getUserByEmail(email);
        return { uid: user.uid, disabled: user.disabled };
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'auth/user-not-found') return null;
        throw error;
      }
    },

    memberSince: async (householdId, uid) =>
      stampOf((await firestore.doc(`households/${householdId}/members/${uid}`).get()).get('since')),

    membershipsOf: async uid => {
      const listed = await firestore
        .collection(`users/${uid}/households`)
        .limit(MEMBERSHIP_READ_BOUND + 1)
        .get();
      const overflow = listed.docs.length > MEMBERSHIP_READ_BOUND;
      const named = listed.docs
        .slice(0, MEMBERSHIP_READ_BOUND)
        .filter(entry => isHouseholdId(entry.id));
      if (named.length === 0) return { entries: [], overflow };
      const read = await firestore.getAll(
        ...named.flatMap(entry => [
          firestore.doc(`households/${entry.id}/members/${uid}`),
          firestore.doc(`households/${entry.id}`),
        ])
      );
      return {
        entries: named.map((entry, i) => ({
          householdId: entry.id,
          since: stampOf(entry.get('since')),
          ended: entry.get('endedAt') !== undefined,
          memberSince: stampOf(read[2 * i].get('since')),
          householdCreatedAt: stampOf(read[2 * i + 1].get('createdAt')),
        })),
        overflow,
      };
    },

    countMembers: async (householdId, createdAt) =>
      liveMemberCount(await membersOf(householdId).get(), createdAt),

    pendingInvites: async householdId => pendingOf(await invitesTo(householdId).get()),

    chargeMail: (inviteeUid, now) =>
      firestore.runTransaction(async transaction => {
        const quotaRef = firestore.doc(`inviteQuotas/${inviteeUid}`);
        const budgetRef = firestore.doc('mailBudget/daily');
        const [quota, budget] = await transaction.getAll(quotaRef, budgetRef);
        const charge = nextMailCharge(quota.data(), budget.data(), now);
        if (charge.send) {
          transaction.set(quotaRef, charge.recipient, { merge: true });
          transaction.set(budgetRef, charge.budget);
        }
        return charge.send;
      }),

    writeInvite: (inviteId, invite) =>
      firestore.runTransaction(async transaction => {
        const members = await transaction.get(membersOf(invite.householdId));
        const invites = await transaction.get(invitesTo(invite.householdId));
        const seat = hasSeat(
          {
            liveMembers: liveMemberCount(members, invite.householdCreatedAt),
            invites: pendingOf(invites),
          },
          {
            inviteeUid: invite.inviteeUid,
            generation: invite.householdCreatedAt,
            now: invite.createdAt.getTime(),
          }
        );
        if (seat) transaction.set(firestore.doc(`householdInvites/${inviteId}`), invite);
        return seat;
      }),

    recordMail: async (inviteId, mail) => {
      await firestore.doc(`householdInvites/${inviteId}`).update({ mail });
    },

    sendMail,

    deadline: timerDeadline,

    log,
  };
}
