import Foundation
import LocalAuthentication

/// The vocabulary the unlock screen is written against. LocalAuthentication
/// reports a dozen distinct failures, but the web layer only ever branches
/// four ways — offer the PIN again, say biometry is locked out until a
/// passcode unlock, stop offering biometry at all, or retry — so the codes are
/// collapsed here rather than repeated in a switch on the other side of the
/// bridge. They travel as strings because that is all a Capacitor rejection
/// carries, so renaming one silently breaks the web layer that switches on
/// them.
///
/// Foundation and LocalAuthentication only: the file is compiled into the
/// AppTests logic bundle as well as the app, and that bundle links no
/// Capacitor.
enum BiometricOutcome {
    static func code(for error: Error?) -> String {
        guard let code = (error as? LAError)?.code else { return "failed" }

        switch code {
        case .userCancel, .userFallback, .systemCancel, .appCancel:
            return "cancelled"
        case .biometryLockout, .touchIDLockout:
            return "lockedOut"
        case .biometryNotAvailable, .biometryNotEnrolled, .passcodeNotSet,
             .touchIDNotAvailable, .touchIDNotEnrolled:
            return "unavailable"
        case .authenticationFailed, .invalidContext, .notInteractive, .companionNotAvailable:
            return "failed"
        @unknown default:
            return "failed"
        }
    }

    static func biometry(_ type: LABiometryType) -> String {
        switch type {
        case .faceID:
            return "faceId"
        case .touchID:
            return "touchId"
        default:
            return "none"
        }
    }
}
