import UIKit
import WebKit
import UserNotifications

final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let wwwRoot: URL

    init(wwwRoot: URL) {
        self.wwwRoot = wwwRoot
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else { return }
        var relPath = url.path
        if relPath.isEmpty || relPath == "/" { relPath = "/index.html" }
        let clean = relPath.hasPrefix("/") ? String(relPath.dropFirst()) : relPath
        let fileURL = wwwRoot.appendingPathComponent(clean)

        let data: Data
        let targetURL: URL
        if let d = try? Data(contentsOf: fileURL) {
            data = d
            targetURL = fileURL
        } else if let fallback = try? Data(contentsOf: wwwRoot.appendingPathComponent("index.html")) {
            data = fallback
            targetURL = wwwRoot.appendingPathComponent("index.html")
        } else {
            urlSchemeTask.didFailWithError(NSError(domain: "Atelier", code: 404))
            return
        }

        let mime: String
        switch targetURL.pathExtension.lowercased() {
        case "html": mime = "text/html; charset=utf-8"
        case "js": mime = "application/javascript; charset=utf-8"
        case "css": mime = "text/css; charset=utf-8"
        case "svg": mime = "image/svg+xml"
        case "png": mime = "image/png"
        case "json": mime = "application/json"
        default: mime = "application/octet-stream"
        }

        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": mime,
                "Content-Length": "\(data.count)",
                "Access-Control-Allow-Origin": "*",
            ]
        )!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

final class NotificationBridge: NSObject, WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        let enabled = body["enabled"] as? Bool ?? false
        let minutesBefore = body["minutesBefore"] as? Int ?? 15
        let meetings = body["meetings"] as? [[String: Any]] ?? []

        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { requests in
            let ids = requests.map(\.identifier).filter { $0.hasPrefix("atelier_meeting_") }
            center.removePendingNotificationRequests(withIdentifiers: ids)

            guard enabled else { return }

            center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                guard granted else { return }
                let iso = ISO8601DateFormatter()
                iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let isoBasic = ISO8601DateFormatter()

                for m in meetings {
                    guard let id = m["id"] as? String,
                          let title = m["title"] as? String,
                          let startStr = m["start_time"] as? String,
                          let startDate = iso.date(from: startStr) ?? isoBasic.date(from: startStr) else { continue }

                    let fireDate = startDate.addingTimeInterval(TimeInterval(-minutesBefore * 60))
                    let interval = fireDate.timeIntervalSinceNow
                    if interval <= 5 { continue }

                    let content = UNMutableNotificationContent()
                    content.title = "Recordatorio de Reunión"
                    content.body = "\(title) empieza en \(minutesBefore) min"
                    content.sound = .default

                    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
                    let req = UNNotificationRequest(identifier: "atelier_meeting_\(id)", content: content, trigger: trigger)
                    center.add(req)
                }
            }
        }
    }
}

class ViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    private var webView: WKWebView!
    private let notifBridge = NotificationBridge()

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.078, green: 0.078, blue: 0.086, alpha: 1.0)

        let wwwURL = Bundle.main.bundleURL.appendingPathComponent("www")
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(LocalSchemeHandler(wwwRoot: wwwURL), forURLScheme: "app")
        config.userContentController.add(notifBridge, name: "notifications")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(webView)

        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            UIApplication.shared.open(url)
        }
        return nil
    }
}

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.overrideUserInterfaceStyle = .dark
        win.rootViewController = ViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}
