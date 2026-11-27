import Foundation
import Capacitor
import Vision
import UIKit

@objc(VisionOCRPlugin)
public class VisionOCRPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VisionOCRPlugin"
    public let jsName = "VisionOCR"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognizeText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise)
    ]
    
    /// Check if Vision OCR is available on this device
    @objc func isAvailable(_ call: CAPPluginCall) {
        let processInfo = ProcessInfo.processInfo
        let isMacEnvironment = processInfo.isMacCatalystApp || processInfo.isiOSAppOnMac

        if #available(iOS 13.0, *) {
            call.resolve([
                "available": true,
                "isMacEnvironment": isMacEnvironment,
                "supportedLanguages": Self.supportedRecognitionLanguages()
            ])
        } else {
            call.resolve([
                "available": false,
                "isMacEnvironment": isMacEnvironment,
                "supportedLanguages": [String]()
            ])
        }
    }

    /// Everything this device can read, asked of a request configured exactly
    /// like the one recognizeText runs — the answer depends on both the
    /// recognition level and the revision. The web layer routes on this rather
    /// than on a list of languages shipped in the app.
    @available(iOS 13.0, *)
    private static func supportedRecognitionLanguages() -> [String] {
        guard #available(iOS 15.0, *) else { return [] }

        let request = VNRecognizeTextRequest()
        configure(request)
        return (try? request.supportedRecognitionLanguages()) ?? []
    }

    /// Shared so the languages isAvailable reports are the ones recognizeText
    /// will actually use. It asks for the newest revision this OS offers, since
    /// each has read more scripts than the last and automatic language detection
    /// does nothing before revision 3.
    @available(iOS 13.0, *)
    private static func configure(_ request: VNRecognizeTextRequest) {
        request.recognitionLevel = .accurate

        if let latestRevision = VNRecognizeTextRequest.supportedRevisions.max() {
            request.revision = latestRevision
        }

        if #available(iOS 16.0, *), request.revision >= VNRecognizeTextRequestRevision3 {
            request.automaticallyDetectsLanguage = true
        }

        request.usesLanguageCorrection = false
    }
    
    /// Recognize text from a base64-encoded image
    @objc func recognizeText(_ call: CAPPluginCall) {
        guard let imageBase64 = call.getString("image") else {
            call.reject("Missing image parameter")
            return
        }
        
        let base64String = DataURL.stripBase64Prefix(imageBase64)
        
        guard let imageData = Data(base64Encoded: base64String),
              let image = UIImage(data: imageData),
              let cgImage = image.cgImage else {
            call.reject("Failed to decode image")
            return
        }
        
        let languages = call.getArray("languages", String.self) ?? []

        if #available(iOS 13.0, *) {
            performTextRecognition(cgImage: cgImage, languages: languages, call: call)
        } else {
            call.reject("Vision OCR requires iOS 13 or later")
        }
    }
    
    @available(iOS 13.0, *)
    private func performTextRecognition(cgImage: CGImage, languages: [String], call: CAPPluginCall) {
        let request = VNRecognizeTextRequest { [weak self] request, error in
            if let error = error {
                call.reject("Text recognition failed: \(error.localizedDescription)")
                return
            }
            
            guard let observations = request.results as? [VNRecognizedTextObservation] else {
                call.reject("No text observations found")
                return
            }
            
            var textBlocks: [[String: Any]] = []
            var fullText = ""
            var totalConfidence: Float = 0
            var blockCount = 0
            
            for observation in observations {
                guard let topCandidate = observation.topCandidates(1).first else { continue }
                
                let text = topCandidate.string
                let confidence = topCandidate.confidence
                
                let boundingBox = observation.boundingBox
                
                textBlocks.append([
                    "text": text,
                    "confidence": confidence,
                    "boundingBox": [
                        "x": boundingBox.origin.x,
                        "y": boundingBox.origin.y,
                        "width": boundingBox.width,
                        "height": boundingBox.height
                    ]
                ])
                
                fullText += text + "\n"
                totalConfidence += confidence
                blockCount += 1
            }
            
            let averageConfidence = blockCount > 0 ? totalConfidence / Float(blockCount) : 0
            
            call.resolve([
                "text": fullText.trimmingCharacters(in: .whitespacesAndNewlines),
                "blocks": textBlocks,
                "confidence": averageConfidence,
                "blockCount": blockCount
            ])
        }
        
        Self.configure(request)

        if #available(iOS 15.0, *), !languages.isEmpty {
            let supported = (try? request.supportedRecognitionLanguages()) ?? []
            request.recognitionLanguages = languages + supported.filter { !languages.contains($0) }
        }

        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try handler.perform([request])
            } catch {
                call.reject("Failed to perform text recognition: \(error.localizedDescription)")
            }
        }
    }
}
