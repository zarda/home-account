import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import { HouseholdMemberIdentity, isMemberPhotoUrl } from '../../../models';
import { TranslationService } from '../../../core/services/translation.service';
import { givenName, memberDisplayName } from '../../../core/utils/person-name.utils';

/**
 * A household member as a small avatar beside their name.
 *
 * The name is always written out: an avatar alone cannot tell two members
 * apart when neither has a picture and their initials match, and it gives a
 * screen reader nothing to say. So the avatar is decoration, hidden from
 * assistive technology, and what the chip reads as is the name.
 *
 * It takes its size from the text around it, so the same chip sits on a
 * transaction row's small meta line and on a totals line.
 *
 * Each member writes their own picture address, and every viewer's browser
 * would fetch it. Only an address on the sign-in provider's picture hosts is
 * loaded, whatever a document holds: any other shows the initial and fetches
 * nothing.
 */
@Component({
  selector: 'app-member-chip',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-chip.component.html',
  styleUrl: './member-chip.component.scss'
})
export class MemberChipComponent {
  private readonly translation = inject(TranslationService);

  member = input.required<HouseholdMemberIdentity>();

  /**
   * The member's place among those of the list who gave no name
   * (`namelessOrdinals`), where the list tells them apart; with none the
   * word for a nameless member stands alone.
   */
  listNumber = input<number | undefined>(undefined);

  /**
   * Resets whenever the picture's address changes, so a failure never
   * outlives the picture that failed.
   */
  protected readonly photoFailed = linkedSignal({
    source: () => this.member().photoURL,
    computation: () => false
  });

  protected readonly photo = computed(() => {
    const url = this.member().photoURL;
    return !this.photoFailed() && isMemberPhotoUrl(url) ? url : null;
  });

  /** Empty when the member gave no name: the rules allow that. */
  private readonly given = computed(() => givenName(this.member().displayName));

  /** What the chip says: the name, or the word for a member who gave none. */
  protected readonly name = computed(() =>
    memberDisplayName(this.member().displayName, (key, params) => this.translation.t(key, params), 'start', this.listNumber()));

  /**
   * By code point, so a name that opens with a character outside the Basic
   * Multilingual Plane is not split in half. Only a name gives an initial.
   */
  protected readonly initial = computed(() => Array.from(this.given())[0]?.toLocaleUpperCase() ?? '');
}
