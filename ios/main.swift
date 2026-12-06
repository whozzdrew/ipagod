import UIKit
import WebKit

class ViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView!
    private var setupView: UIView!
    private var urlField: UITextField!
    private var errorLabel: UILabel!
    private var connectButton: UIButton!
    private let defaultUrlKey = "atelier_server_url"

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.086, green: 0.086, blue: 0.094, alpha: 1.0)

        setupWebView()
        setupConnectScreen()

        if let saved = UserDefaults.standard.string(forKey: defaultUrlKey),
           let url = URL(string: saved) {
            showWebView(url: url)
        } else {
            showSetupScreen()
        }
    }

    private func setupWebView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        view.addSubview(webView)

        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
    }

    private func setupConnectScreen() {
        setupView = UIView()
        setupView.translatesAutoresizingMaskIntoConstraints = false
        setupView.backgroundColor = view.backgroundColor
        view.addSubview(setupView)

        NSLayoutConstraint.activate([
            setupView.topAnchor.constraint(equalTo: view.topAnchor),
            setupView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            setupView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            setupView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        let logo = UILabel()
        logo.text = "A"
        logo.textColor = .white
        logo.font = .systemFont(ofSize: 22, weight: .semibold)
        logo.textAlignment = .center
        logo.backgroundColor = UIColor(red: 0.0, green: 0.478, blue: 1.0, alpha: 1.0)
        logo.layer.cornerRadius = 12
        logo.clipsToBounds = true
        logo.translatesAutoresizingMaskIntoConstraints = false

        let titleLabel = UILabel()
        titleLabel.text = "Atelier Agency OS"
        titleLabel.textColor = .white
        titleLabel.font = .systemFont(ofSize: 22, weight: .semibold)
        titleLabel.textAlignment = .center

        let subtitleLabel = UILabel()
        subtitleLabel.text = "Ingresa la dirección de tu Mac (en el mismo Wi-Fi) para sincronizar tu cuenta."
        subtitleLabel.textColor = UIColor(white: 0.65, alpha: 1.0)
        subtitleLabel.font = .systemFont(ofSize: 13)
        subtitleLabel.textAlignment = .center
        subtitleLabel.numberOfLines = 0

        urlField = UITextField()
        urlField.placeholder = "http://192.168.1.X:3456"
        urlField.textColor = .white
        urlField.tintColor = UIColor(red: 0.0, green: 0.478, blue: 1.0, alpha: 1.0)
        urlField.backgroundColor = UIColor(white: 1.0, alpha: 0.07)
        urlField.layer.cornerRadius = 10
        urlField.layer.borderWidth = 1
        urlField.layer.borderColor = UIColor(white: 1.0, alpha: 0.12).cgColor
        urlField.keyboardType = .URL
        urlField.autocapitalizationType = .none
        urlField.autocorrectionType = .no
        urlField.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 12, height: 44))
        urlField.leftViewMode = .always
        urlField.attributedPlaceholder = NSAttributedString(
            string: "http://192.168.1.X:3456",
            attributes: [.foregroundColor: UIColor(white: 0.45, alpha: 1.0)]
        )
        urlField.translatesAutoresizingMaskIntoConstraints = false
        urlField.heightAnchor.constraint(equalToConstant: 44).isActive = true

        errorLabel = UILabel()
        errorLabel.textColor = UIColor(red: 1.0, green: 0.35, blue: 0.35, alpha: 1.0)
        errorLabel.font = .systemFont(ofSize: 12)
        errorLabel.textAlignment = .center
        errorLabel.numberOfLines = 0
        errorLabel.isHidden = true

        connectButton = UIButton(type: .system)
        connectButton.setTitle("Conectar", for: .normal)
        connectButton.setTitleColor(.white, for: .normal)
        connectButton.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
        connectButton.backgroundColor = UIColor(red: 0.0, green: 0.478, blue: 1.0, alpha: 1.0)
        connectButton.layer.cornerRadius = 10
        connectButton.translatesAutoresizingMaskIntoConstraints = false
        connectButton.heightAnchor.constraint(equalToConstant: 44).isActive = true
        connectButton.addTarget(self, action: #selector(handleConnect), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [logo, titleLabel, subtitleLabel, urlField, errorLabel, connectButton])
        stack.axis = .vertical
        stack.spacing = 14
        stack.alignment = .fill
        stack.translatesAutoresizingMaskIntoConstraints = false
        setupView.addSubview(stack)

        NSLayoutConstraint.activate([
            logo.widthAnchor.constraint(equalToConstant: 48),
            logo.heightAnchor.constraint(equalToConstant: 48),
            stack.centerYAnchor.constraint(equalTo: setupView.centerYAnchor, constant: -30),
            stack.leadingAnchor.constraint(equalTo: setupView.leadingAnchor, constant: 28),
            stack.trailingAnchor.constraint(equalTo: setupView.trailingAnchor, constant: -28),
        ])
    }

    @objc private func handleConnect() {
        view.endEditing(true)
        var raw = urlField.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !raw.hasPrefix("http://") && !raw.hasPrefix("https://") {
            raw = "http://\(raw)"
        }
        guard let url = URL(string: raw), url.host != nil else {
            errorLabel.text = "Ingresa una dirección válida, por ejemplo: http://192.168.1.68:3456"
            errorLabel.isHidden = false
            return
        }
        errorLabel.isHidden = true
        UserDefaults.standard.set(raw, forKey: defaultUrlKey)
        showWebView(url: url)
    }

    private func showSetupScreen() {
        setupView.isHidden = false
        webView.isHidden = true
    }

    private func showWebView(url: URL) {
        setupView.isHidden = true
        webView.isHidden = false
        webView.load(URLRequest(url: url))
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        urlField.text = UserDefaults.standard.string(forKey: defaultUrlKey)
        errorLabel.text = "No se pudo conectar (\(error.localizedDescription)). Verifica que la app esté abierta en tu Mac."
        errorLabel.isHidden = false
        showSetupScreen()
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
