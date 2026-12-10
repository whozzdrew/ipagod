import UIKit

// MARK: - Supabase REST Client
final class SupabaseAPI {
    static let shared = SupabaseAPI()
    private let baseURL = "https://cgexoiknmboridqarpul.supabase.co/rest/v1"
    private let apiKey = "sb_publishable_TdGksS_aZ2p4lBvP5va24Q_VBrfGZmT"

    func fetch<T: Decodable>(_ table: String, query: String = "select=*&order=created_at.desc", completion: @escaping (Result<[T], Error>) -> Void) {
        guard let url = URL(string: "\(baseURL)/\(table)?\(query)") else { return }
        var req = URLRequest(url: url)
        req.setValue(apiKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")

        URLSession.shared.dataTask(with: req) { data, _, err in
            DispatchQueue.main.async {
                if let err = err { completion(.failure(err)); return }
                guard let data = data else { completion(.success([])); return }
                do {
                    let decoded = try JSONDecoder().decode([T].self, from: data)
                    completion(.success(decoded))
                } catch {
                    completion(.success([]))
                }
            }
        }.resume()
    }

    func insert(_ table: String, body: [String: Any], completion: @escaping (Bool) -> Void) {
        guard let url = URL(string: "\(baseURL)/\(table)") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue(apiKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("return=minimal", forHTTPHeaderField: "Prefer")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)

        URLSession.shared.dataTask(with: req) { _, resp, _ in
            DispatchQueue.main.async {
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 500
                completion(code >= 200 && code < 300)
            }
        }.resume()
    }

    func delete(_ table: String, id: String, completion: @escaping (Bool) -> Void) {
        guard let url = URL(string: "\(baseURL)/\(table)?id=eq.\(id)") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "DELETE"
        req.setValue(apiKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")

        URLSession.shared.dataTask(with: req) { _, resp, _ in
            DispatchQueue.main.async {
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 500
                completion(code >= 200 && code < 300)
            }
        }.resume()
    }
}

// MARK: - Models
struct LeadItem: Decodable {
    let id: String
    let full_name: String?
    let email: String?
    let company: String?
    let stage: String?
    let estimated_budget: Double?
}

struct MeetingItem: Decodable {
    let id: String
    let title: String?
    let client_name: String?
    let start_time: String?
    let status: String?
}

struct ClientItem: Decodable {
    let id: String
    let full_name: String?
    let company: String?
    let contract_value: Double?
    let payment_status: String?
}

// MARK: - Overview VC
class OverviewVC: UITableViewController {
    private var leadsCount = 0
    private var meetingsCount = 0
    private var clientsCount = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Overview"
        navigationController?.navigationBar.prefersLargeTitles = true
        tableView = UITableView(frame: .zero, style: .insetGrouped)
        refreshControl = UIRefreshControl()
        refreshControl?.addTarget(self, action: #selector(loadData), for: .valueChanged)
        loadData()
    }

    @objc private func loadData() {
        let group = DispatchGroup()
        group.enter()
        SupabaseAPI.shared.fetch("leads") { (res: Result<[LeadItem], Error>) in
            if case .success(let items) = res { self.leadsCount = items.count }
            group.leave()
        }
        group.enter()
        SupabaseAPI.shared.fetch("meetings") { (res: Result<[MeetingItem], Error>) in
            if case .success(let items) = res { self.meetingsCount = items.count }
            group.leave()
        }
        group.enter()
        SupabaseAPI.shared.fetch("clients") { (res: Result<[ClientItem], Error>) in
            if case .success(let items) = res { self.clientsCount = items.count }
            group.leave()
        }
        group.notify(queue: .main) {
            self.refreshControl?.endRefreshing()
            self.tableView.reloadData()
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { 3 }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .value1, reuseIdentifier: nil)
        switch indexPath.row {
        case 0:
            cell.textLabel?.text = "Total Leads"
            cell.detailTextLabel?.text = "\(leadsCount)"
        case 1:
            cell.textLabel?.text = "Meetings"
            cell.detailTextLabel?.text = "\(meetingsCount)"
        default:
            cell.textLabel?.text = "Active Clients"
            cell.detailTextLabel?.text = "\(clientsCount)"
        }
        cell.selectionStyle = .none
        return cell
    }
}

// MARK: - Leads VC
class LeadsVC: UITableViewController {
    private var leads: [LeadItem] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Leads"
        navigationController?.navigationBar.prefersLargeTitles = true
        tableView = UITableView(frame: .zero, style: .insetGrouped)
        navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .add, target: self, action: #selector(addLead))
        refreshControl = UIRefreshControl()
        refreshControl?.addTarget(self, action: #selector(loadLeads), for: .valueChanged)
        loadLeads()
    }

    @objc private func loadLeads() {
        SupabaseAPI.shared.fetch("leads") { (res: Result<[LeadItem], Error>) in
            if case .success(let items) = res {
                self.leads = items
                self.tableView.reloadData()
            }
            self.refreshControl?.endRefreshing()
        }
    }

    @objc private func addLead() {
        let alert = UIAlertController(title: "New Lead", message: "All fields are optional", preferredStyle: .alert)
        alert.addTextField { $0.placeholder = "Full Name" }
        alert.addTextField { $0.placeholder = "Email"; $0.keyboardType = .emailAddress }
        alert.addTextField { $0.placeholder = "Company" }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        alert.addAction(UIAlertAction(title: "Add", style: .default) { _ in
            let name = alert.textFields?[0].text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let email = alert.textFields?[1].text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let company = alert.textFields?[2].text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let finalName = !name.isEmpty ? name : (!company.isEmpty ? company : (!email.isEmpty ? email : "Untitled Lead"))
            SupabaseAPI.shared.insert("leads", body: [
                "full_name": finalName,
                "email": email,
                "company": company,
                "stage": "New Lead"
            ]) { _ in
                self.loadLeads()
            }
        })
        present(alert, animated: true)
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        leads.count
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        let l = leads[indexPath.row]
        cell.textLabel?.text = l.full_name ?? "Untitled Lead"
        cell.detailTextLabel?.text = [l.company, l.stage].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        cell.detailTextLabel?.textColor = .secondaryLabel
        return cell
    }

    override func tableView(_ tableView: UITableView, commit editingStyle: UITableViewCell.EditingStyle, forRowAt indexPath: IndexPath) {
        if editingStyle == .delete {
            let id = leads[indexPath.row].id
            SupabaseAPI.shared.delete("leads", id: id) { _ in
                self.loadLeads()
            }
        }
    }
}

// MARK: - Meetings VC
class MeetingsVC: UITableViewController {
    private var meetings: [MeetingItem] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Meetings"
        navigationController?.navigationBar.prefersLargeTitles = true
        tableView = UITableView(frame: .zero, style: .insetGrouped)
        refreshControl = UIRefreshControl()
        refreshControl?.addTarget(self, action: #selector(loadMeetings), for: .valueChanged)
        loadMeetings()
    }

    @objc private func loadMeetings() {
        SupabaseAPI.shared.fetch("meetings", query: "select=*&order=start_time.asc") { (res: Result<[MeetingItem], Error>) in
            if case .success(let items) = res {
                self.meetings = items
                self.tableView.reloadData()
            }
            self.refreshControl?.endRefreshing()
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        meetings.count
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        let m = meetings[indexPath.row]
        cell.textLabel?.text = m.title ?? m.client_name ?? "Meeting"
        cell.detailTextLabel?.text = [m.start_time, m.status].compactMap { $0 }.joined(separator: " · ")
        cell.detailTextLabel?.textColor = .secondaryLabel
        return cell
    }
}

// MARK: - Clients VC
class ClientsVC: UITableViewController {
    private var clients: [ClientItem] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Clients"
        navigationController?.navigationBar.prefersLargeTitles = true
        tableView = UITableView(frame: .zero, style: .insetGrouped)
        refreshControl = UIRefreshControl()
        refreshControl?.addTarget(self, action: #selector(loadClients), for: .valueChanged)
        loadClients()
    }

    @objc private func loadClients() {
        SupabaseAPI.shared.fetch("clients") { (res: Result<[ClientItem], Error>) in
            if case .success(let items) = res {
                self.clients = items
                self.tableView.reloadData()
            }
            self.refreshControl?.endRefreshing()
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        clients.count
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        let c = clients[indexPath.row]
        cell.textLabel?.text = c.company ?? c.full_name ?? "Client"
        let val = c.contract_value ?? 0
        cell.detailTextLabel?.text = "$\(Int(val)) · \(c.payment_status ?? "Pending")"
        cell.detailTextLabel?.textColor = .secondaryLabel
        return cell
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
        win.overrideUserInterfaceStyle = .dark

        let overview = UINavigationController(rootViewController: OverviewVC())
        overview.tabBarItem = UITabBarItem(title: "Overview", image: UIImage(systemName: "square.grid.2x2"), tag: 0)

        let leads = UINavigationController(rootViewController: LeadsVC())
        leads.tabBarItem = UITabBarItem(title: "Leads", image: UIImage(systemName: "person.2"), tag: 1)

        let meetings = UINavigationController(rootViewController: MeetingsVC())
        meetings.tabBarItem = UITabBarItem(title: "Meetings", image: UIImage(systemName: "calendar"), tag: 2)

        let clients = UINavigationController(rootViewController: ClientsVC())
        clients.tabBarItem = UITabBarItem(title: "Clients", image: UIImage(systemName: "briefcase"), tag: 3)

        let tabs = UITabBarController()
        tabs.viewControllers = [overview, leads, meetings, clients]
        tabs.tabBar.tintColor = UIColor(red: 0.04, green: 0.52, blue: 1.0, alpha: 1.0)

        win.rootViewController = tabs
        win.makeKeyAndVisible()
        self.window = win
        return true
    }
}
