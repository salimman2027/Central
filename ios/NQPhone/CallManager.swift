import Foundation
import UIKit
import PushKit
import CallKit
import AVFoundation

/// المرحلة التانية: الرنّة والموبايل مقفول / التطبيق مقفول.
///
/// إزاي بتشتغل:
/// 1. التطبيق بيسجّل في PushKit (VoIP) وبياخد توكن → الصفحة بتبعته للسيرفر (/calls-app/voip-token).
/// 2. لما حد يتصل على التحويلة، السنترال بيكلّم السيرفر قبل ما يرن → السيرفر يبعت VoIP push لأبل.
/// 3. أبل بتصحّي التطبيق → بنعرض شاشة المكالمة بتاعة الآيفون (CallKit) فورًا،
///    والصفحة بتوصل بالسنترال وتقول للسيرفر «جاهز» → السنترال يبعت المكالمة (فيها هيدر X-NQ-Push).
/// 4. لما الموظف يرد/يرفض من شاشة الآيفون → بنقول للصفحة ترد/ترفض المكالمة دي بالظبط.
final class CallManager: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
    static let shared = CallManager()

    private let registry = PKPushRegistry(queue: .main)
    let provider: CXProvider
    private let controller = CXCallController()

    /// توكن VoIP (hex) — الصفحة بتبعته للسيرفر
    private(set) var token: String = ""
    /// النسخة دي بتستقبل من سيرفرات أبل الحقيقية ولا التجريبية
    let apnsEnv: String = {
        #if DEBUG
        return "dev"
        #else
        return "prod"
        #endif
    }()

    weak var web: WebViewController?

    private struct Call { let id: String; let uuid: UUID; var answered = false; var ended = false }
    private var calls: [UUID: Call] = [:]
    private var timeouts: [UUID: DispatchWorkItem] = [:]

    var hasActiveCall: Bool { calls.values.contains { !$0.ended } }

    override init() {
        let cfg = CXProviderConfiguration()
        cfg.supportsVideo = false
        cfg.maximumCallGroups = 1
        cfg.maximumCallsPerCallGroup = 1
        cfg.supportedHandleTypes = [.phoneNumber, .generic]
        cfg.includesCallsInRecents = true
        if let img = UIImage(named: "CallKitIcon") { cfg.iconTemplateImageData = img.pngData() }
        provider = CXProvider(configuration: cfg)
        super.init()
        provider.setDelegate(self, queue: .main)
    }

    func start() {
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
    }

    private func uuid(for id: String) -> UUID? { calls.values.first { $0.id == id && !$0.ended }?.uuid }

    // MARK: - PushKit

    func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
        token = credentials.token.map { String(format: "%02x", $0) }.joined()
        web?.sendVoipToken()
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        token = ""
        web?.sendVoipToken()
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload,
                      for type: PKPushType, completion: @escaping () -> Void) {
        let d = payload.dictionaryPayload
        let id = (d["id"] as? String) ?? UUID().uuidString
        let num = (d["num"] as? String) ?? ""
        let name = (d["name"] as? String) ?? ""
        // أبل بتلزمنا نعرض مكالمة لكل VoIP push — حتى لو مكررة أو متأخرة (وإلا بتوقف الـ push عن التطبيق)
        reportIncoming(id: id, num: num, name: name, completion: completion)
    }

    private func reportIncoming(id: String, num: String, name: String, completion: @escaping () -> Void) {
        let u = UUID()
        let up = CXCallUpdate()
        let shown = name.trimmingCharacters(in: .whitespaces).isEmpty ? (num.isEmpty ? "مكالمة واردة" : num) : name
        up.remoteHandle = CXHandle(type: num.isEmpty ? .generic : .phoneNumber, value: num.isEmpty ? shown : num)
        up.localizedCallerName = shown
        up.hasVideo = false
        up.supportsHolding = false
        up.supportsGrouping = false
        up.supportsUngrouping = false
        up.supportsDTMF = true
        let dup = uuid(for: id) != nil
        calls[u] = Call(id: id, uuid: u)
        provider.reportNewIncomingCall(with: u, update: up) { [weak self] err in
            guard let self = self else { completion(); return }
            if err != nil {
                // «مش مسموح» (مثلاً الموظف عامل Do Not Disturb أو في مكالمة شريحة) → السنترال هيكمّل عادي
                self.calls[u] = nil
            } else if dup {
                // push مكرر لنفس المكالمة: نقفله على طول
                self.calls[u]?.ended = true
                self.provider.reportCall(with: u, endedAt: nil, reason: .remoteEnded)
            } else {
                self.web?.pushArrived(id: id)
                // لو المكالمة ماوصلتش من السنترال خلال 40 ثانية (المتصل قفل بدري) نقفل شاشة الآيفون
                let w = DispatchWorkItem { [weak self] in self?.finish(u, reason: .unanswered) }
                self.timeouts[u] = w
                DispatchQueue.main.asyncAfter(deadline: .now() + 40, execute: w)
            }
            completion()
        }
    }

    // MARK: - من الصفحة

    /// المكالمة وصلت فعلاً من السنترال (فيها X-NQ-Push = id)
    func sipArrived(id: String) {
        guard let u = uuid(for: id) else { return }
        timeouts[u]?.cancel(); timeouts[u] = nil
        // لو رد قبل ما المكالمة توصل، الصفحة عارفة وهترد لوحدها
    }

    /// المكالمة خلصت في الصفحة (المتصل قفل / خلصت / اترفضت)
    func sipEnded(id: String, answered: Bool) {
        guard let u = uuid(for: id) else { return }
        finish(u, reason: answered ? .remoteEnded : .unanswered)
    }

    /// المكالمة اترد عليها من شاشة الصفحة نفسها (التطبيق مفتوح)
    func sipAnswered(id: String) {
        guard let u = uuid(for: id), calls[u]?.answered == false else { return }
        calls[u]?.answered = true   // عشان الـ answer action اللي جاي مايردش تاني في الصفحة
        controller.request(CXTransaction(action: CXAnswerCallAction(call: u))) { _ in }
    }

    /// الموظف قفل من زرار الصفحة → نقفل شاشة الآيفون
    func hangupFromPage(id: String) {
        guard let u = uuid(for: id) else { return }
        controller.request(CXTransaction(action: CXEndCallAction(call: u))) { [weak self] err in
            if err != nil { self?.finish(u, reason: .remoteEnded) }
        }
    }

    private func finish(_ u: UUID, reason: CXCallEndedReason) {
        timeouts[u]?.cancel(); timeouts[u] = nil
        guard let c = calls[u], !c.ended else { return }
        calls[u]?.ended = true
        provider.reportCall(with: u, endedAt: nil, reason: reason)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.calls[u] = nil }
    }

    // MARK: - CXProviderDelegate (شاشة الآيفون)

    func providerDidReset(_ provider: CXProvider) {
        for (u, c) in calls where !c.ended { web?.callkit("end", id: c.id); calls[u]?.ended = true }
        calls.removeAll()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard let c = calls[action.callUUID] else { action.fail(); return }
        // جلسة الصوت لازم تبقى جاهزة قبل ما iOS يفعّلها
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .allowBluetoothA2DP])
        if !c.answered {   // الرد جه من شاشة الآيفون (مش من زرار الصفحة)
            calls[action.callUUID]?.answered = true
            web?.callkit("answer", id: c.id)
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        if let c = calls[action.callUUID] {
            web?.callkit(c.answered ? "hangup" : "reject", id: c.id)
            timeouts[action.callUUID]?.cancel(); timeouts[action.callUUID] = nil
            calls[action.callUUID]?.ended = true
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        if let c = calls[action.callUUID] { web?.callkit(action.isMuted ? "mute" : "unmute", id: c.id) }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXPlayDTMFCallAction) {
        if let c = calls[action.callUUID] { web?.callkit("dtmf:" + action.digits, id: c.id) }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        web?.callkit("audio", id: "")
    }

    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {}
}
