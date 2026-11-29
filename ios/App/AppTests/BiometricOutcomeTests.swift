import XCTest
import LocalAuthentication

final class BiometricOutcomeTests: XCTestCase {
    func testUserCancelIsCancelled() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.userCancel)), "cancelled")
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.systemCancel)), "cancelled")
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.appCancel)), "cancelled")
    }

    /// The fallback button is blanked out, so `.userFallback` arrives only when
    /// the sheet is dismissed some other way, never as a request for a passcode
    /// the app does not want the system to collect.
    func testUserFallbackIsCancelled() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.userFallback)), "cancelled")
    }

    func testBiometryLockoutIsLockedOut() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.biometryLockout)), "lockedOut")
    }

    func testBiometryNotAvailableIsUnavailable() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.biometryNotAvailable)), "unavailable")
    }

    func testBiometryNotEnrolledIsUnavailable() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.biometryNotEnrolled)), "unavailable")
    }

    func testPasscodeNotSetIsUnavailable() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.passcodeNotSet)), "unavailable")
    }

    func testAuthenticationFailedIsFailed() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.authenticationFailed)), "failed")
    }

    func testAnUnrecognizedErrorIsFailed() {
        XCTAssertEqual(BiometricOutcome.code(for: LAError(.invalidContext)), "failed")
        XCTAssertEqual(BiometricOutcome.code(for: NSError(domain: "com.homeaccount.other", code: 42)), "failed")
        XCTAssertEqual(BiometricOutcome.code(for: nil), "failed")
    }

    func testBridgedNSErrorIsReadAsItsLACode() {
        let raw = NSError(domain: LAErrorDomain, code: LAError.userCancel.rawValue)
        XCTAssertEqual(BiometricOutcome.code(for: raw), "cancelled")
    }

    func testFaceIDAndTouchIDAreNamed() {
        XCTAssertEqual(BiometricOutcome.biometry(.faceID), "faceId")
        XCTAssertEqual(BiometricOutcome.biometry(.touchID), "touchId")
    }

    func testNoBiometryIsNone() {
        XCTAssertEqual(BiometricOutcome.biometry(.none), "none")
    }
}
