import Foundation
import Darwin

// A file lock protects reservations across overlapping extension processes.
// Persist before networking so process suspension cannot reset the request cap.
enum RequestBudget {
    struct State: Codable { var day: Int; var count: Int; var last: Double }
    static func use(reserve: Bool) throws -> Int {
        let fm = FileManager.default
        let directory = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let lock = directory.appendingPathComponent("pink-budget.lock")
        let fd = Darwin.open(lock.path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
        guard fd >= 0 else { throw PinkError("Não foi possível abrir o contador de solicitações.") }
        defer { Darwin.close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw PinkError("Não foi possível bloquear o contador de solicitações.") }
        defer { flock(fd, LOCK_UN) }
        let file = directory.appendingPathComponent("pink-budget.json")
        let now = Date().timeIntervalSince1970, day = Int(now / 86400)
        var state = State(day: day, count: 0, last: 0)
        if fm.fileExists(atPath: file.path) {
            do { state = try JSONDecoder().decode(State.self, from: Data(contentsOf: file)) }
            catch { throw PinkError("O contador local está inválido. Reinstale a versão de teste para repará-lo.") }
            if day > state.day { state.day = day; state.count = 0 }
        }
        if reserve {
            guard state.count < 100 else { throw PinkError("Limite de 100 reescritas por dia UTC atingido. Aguarde o próximo dia.") }
            guard now - state.last >= 15 else { throw PinkError("Aguarde pelo menos 15 segundos antes de retomar.") }
            state.count += 1; state.last = now
            try JSONEncoder().encode(state).write(to: file, options: [.atomic, .completeFileProtection])
        }
        return state.count
    }
}
