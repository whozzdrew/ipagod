import UIKit
import WebKit

class ViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView!
    private let defaultUrlKey = "atelier_server_url"

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.086, green: 0.086, blue: 0.094, alpha: 1.0)

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        view.addSubview(webView)

        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        if let saved = UserDefaults.standard.string(forKey: defaultUrlKey),
           let url = URL(string: saved) {
            webView.load(URLRequest(url: url))
        } else {
            promptForServerUrl()
        }
    }

    private func promptForServerUrl() {
        let alert = UIAlertController(
            title: "Connect Workspace",
            message: "Enter your Atelier server URL (e.g. https://your-app.vercel.app or http://192.168.1.x:3000)",
            preferredStyle: .alert
        )
        alert.addTextField { tf in
            tf.placeholder = "https://..."
            tf.keyboardType = .URL
            tf.autocapitalizationType = .none
            tf.autocorrectionType = .no
        }
        alert.addAction(UIAlertAction(title: "Connect", style: .default) { _ in
            guard let text = alert.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines),
                  let url = URL(string: text),
                  url.scheme == "http" || url.scheme == "https" else {
                self.promptForServerUrl()
                return
            }
            UserDefaults.standard.set(text, forKey: self.defaultUrlKey)
            self.webView.load(URLRequest(url: url))
        })
        DispatchQueue.main.async {
            self.present(alert, animated: true)
        }
    }
}

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.rootViewController = ViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }
}
