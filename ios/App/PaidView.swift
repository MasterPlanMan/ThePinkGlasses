import SwiftUI
import StoreKit

// Apple verifies the purchase on-device; the backend verifies the same signed JWS
// and only then creates the anonymous account and grants the monthly allowance.
struct PaidView: View {
    @State private var recoveryCode = ""
    @State private var model = "gpt-6-luna"
    @State private var remaining: Int?
    @State private var paid = false
    @State private var product: Product?
    @State private var monthlyAllowance = 0
    @State private var status = "Carregando a assinatura…"
    @State private var working = false
    @State private var accountID: UUID?
    @State private var connectedToken = ""
    @State private var subscribed = false
    @State private var showDelete = false

    var body: some View {
        Form {
            Section("Assinatura OpenAI") {
                Text("Os comentários selecionados passam pelo serviço Pink Glasses e são enviados à OpenAI para reescrita. Nada é publicado nas redes sociais.")
                if !HostedClient.isConfigured {
                    Text("Compras indisponíveis nesta versão: o serviço HTTPS ainda não foi configurado.")
                }
                if let remaining {
                    Text("Uso restante neste período: \(remaining) unidades").font(.headline)
                }
                if subscribed { Text("Assinatura ativa.").foregroundStyle(.green) }
            }

            Section("Modelo") {
                Picker("Modelo OpenAI", selection: $model) {
                    Text("Luna · 1 unidade por comentário").tag("gpt-6-luna")
                    Text("Terra · 10 unidades por comentário").tag("gpt-6.1-terra")
                }
                Text("Luna prioriza economia. Terra oferece uma reescrita mais forte e usa 10 unidades. Resultados sem mudança também contam; falhas de geração devolvem as unidades.").font(.footnote)
                Button("Usar este modelo no Safari") { saveModel() }
                    .disabled(working || accountID == nil || !paid)
            }

            Section("Plano mensal") {
                if let product {
                    Text(product.displayName).font(.headline)
                    Button("Assinar por \(product.displayPrice) por mês") { Task { await purchase(product) } }
                        .disabled(working || subscribed)
                    Text("Inclui \(monthlyAllowance) unidades de reescrita por período mensal. A assinatura renova automaticamente até ser cancelada. A Apple mostra e confirma o preço local antes da compra.").font(.footnote)
                } else {
                    Text("A assinatura aparecerá quando o produto estiver disponível nesta conta e região da App Store.")
                }
                Button("Restaurar compra") { Task { await refreshAndRecover() } }.disabled(working)
                Link("Gerenciar ou cancelar assinatura", destination: URL(string: "https://apps.apple.com/account/subscriptions")!)
                Link("Política de privacidade", destination: URL(string: "https://github.com/MasterPlanMan/ThePinkGlasses/blob/main/PRIVACY.md")!)
                Link("Termos de uso da Apple", destination: URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!)
                Text("Cancelar a renovação mantém o serviço até o fim do período já pago. A franquia não utilizada termina com esse período.").font(.footnote)
                if working { ProgressView() }
                Text(status).font(.footnote).accessibilityIdentifier("paid-status")
            }

            Section("Recuperação avançada") {
                SecureField("Código de uma conta existente", text: $recoveryCode)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                Button("Conectar conta existente") { Task { await connect() } }
                    .disabled(working || recoveryCode.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Text("Novos clientes não precisam de código: a conta é criada pela compra verificada. Este campo preserva o acesso de contas piloto antigas.").font(.footnote)
            }

            if accountID != nil {
                Section("Conta Pink Glasses") {
                    Button("Apagar conta e dados", role: .destructive) { showDelete = true }
                    Text("Apagar encerra o acesso imediatamente, mas não cancela a cobrança da Apple. Cancele a assinatura acima antes de apagar. Um identificador mínimo é mantido para impedir que notificações de renovação recriem a conta.").font(.footnote)
                }
            }
        }
        .navigationTitle("Assinatura OpenAI")
        .confirmationDialog("Apagar permanentemente a conta Pink Glasses?", isPresented: $showDelete, titleVisibility: .visible) {
            Button("Apagar conta", role: .destructive) { Task { await deleteAccount() } }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Isso apaga a configuração, o uso e os resultados em cache. A assinatura Apple precisa ser cancelada separadamente.")
        }
        .task {
            await loadCatalog()
            if let saved = try? KeyStore.load(), saved.isHosted {
                recoveryCode = saved.key
                model = ["gpt-6-luna", "gpt-6.1-terra"].contains(saved.model) ? saved.model : "gpt-6-luna"
                await connect()
                await recoverTransactions(syncFirst: false)
            } else {
                await recoverTransactions(syncFirst: false)
            }
            for await result in StoreKit.Transaction.updates {
                if Task.isCancelled { break }
                do { try await deliver(result) } catch { status = error.localizedDescription }
            }
        }
    }

    @MainActor private func loadCatalog() async {
        guard HostedClient.isConfigured else { status = "O serviço pago ainda não foi configurado nesta versão."; return }
        do {
            let catalog = try await HostedClient.call("catalog")
            monthlyAllowance = catalog["packCredits"] as? Int ?? 0
            guard let productID = catalog["productID"] as? String else { throw PinkError("Produto inválido no serviço.") }
            product = try await Product.products(for: [productID]).first
            if product?.type != .autoRenewable || product?.subscription?.subscriptionPeriod.unit != .month || product?.subscription?.subscriptionPeriod.value != 1 {
                product = nil
            }
            status = product == nil ? "Produto mensal não encontrado na App Store." : "Pronto para assinar ou restaurar."
        } catch { status = error.localizedDescription }
    }

    @MainActor private func connect() async {
        working = true; defer { working = false }
        do {
            let token = recoveryCode.trimmingCharacters(in: .whitespacesAndNewlines)
            let account = try await HostedClient.call("account", token: token)
            guard let id = account["id"] as? String, let uuid = UUID(uuidString: id) else { throw PinkError("Conta inválida.") }
            connectedToken = token; accountID = uuid
            apply(account)
            try KeyStore.save(key: token, model: model, provider: "openai")
            status = "Conta conectada. O Safari usará o modelo salvo."
        } catch { status = error.localizedDescription }
    }

    private func saveModel() {
        do {
            guard accountID != nil, paid else { throw PinkError("Restaure ou assine o plano primeiro.") }
            try KeyStore.save(key: connectedToken, model: model, provider: "openai")
            status = "Modelo salvo. O Safari detecta a mudança automaticamente."
        } catch { status = error.localizedDescription }
    }

    @MainActor private func apply(_ account: [String: Any]) {
        remaining = account["credits"] as? Int
        paid = (account["paid"] as? Int ?? 0) != 0
        subscribed = account["subscriptionActive"] as? Bool ?? false
    }

    @MainActor private func deliver(_ result: VerificationResult<StoreKit.Transaction>) async throws {
        guard case .verified(let transaction) = result else { throw PinkError("A Apple não verificou esta compra.") }
        guard let purchaseAccountID = transaction.appAccountToken else { throw PinkError("A compra não contém a conta Pink Glasses.") }
        let response: [String: Any]
        if purchaseAccountID == accountID, !connectedToken.isEmpty {
            response = try await HostedClient.call("purchases", token: connectedToken, body: ["signedTransaction": result.jwsRepresentation])
        } else {
            response = try await HostedClient.call("register", body: ["signedTransaction": result.jwsRepresentation])
            guard let token = response["token"] as? String else { throw PinkError("O serviço não retornou a conta recuperada.") }
            connectedToken = token; recoveryCode = token; accountID = purchaseAccountID
            try KeyStore.save(key: token, model: model, provider: "openai")
        }
        apply(response)
        await transaction.finish() // Finish only after durable, server-side fulfillment.
        status = "Assinatura confirmada e uso mensal atualizado."
    }

    @MainActor private func purchase(_ product: Product) async {
        let purchaseAccountID = accountID ?? UUID()
        working = true; defer { working = false }
        do {
            switch try await product.purchase(options: [.appAccountToken(purchaseAccountID)]) {
            case .success(let verification): try await deliver(verification)
            case .pending: status = "Compra pendente de aprovação. O plano ainda não foi ativado."
            case .userCancelled: status = "Compra cancelada."
            @unknown default: status = "Estado de compra desconhecido. Use Restaurar compra."
            }
        } catch { status = "Não foi possível confirmar: \(error.localizedDescription). Use Restaurar compra antes de tentar comprar novamente." }
    }

    @MainActor private func recoverTransactions(syncFirst: Bool) async {
        working = true; defer { working = false }
        if syncFirst {
            do { try await AppStore.sync() } catch { status = "Não foi possível consultar as compras da App Store."; return }
        }
        var found = false
        do {
            for await transaction in StoreKit.Transaction.unfinished { found = true; try await deliver(transaction) }
            for await transaction in StoreKit.Transaction.currentEntitlements { found = true; try await deliver(transaction) }
            if !found { status = "Nenhuma assinatura ativa foi encontrada para restaurar." }
        } catch { status = error.localizedDescription }
    }

    @MainActor private func refreshAndRecover() async { await recoverTransactions(syncFirst: true) }

    @MainActor private func deleteAccount() async {
        guard !connectedToken.isEmpty else { return }
        working = true; defer { working = false }
        do {
            _ = try await HostedClient.call("account", token: connectedToken, method: "DELETE")
            try KeyStore.remove()
            recoveryCode = ""; connectedToken = ""; accountID = nil; remaining = nil; paid = false; subscribed = false; model = "gpt-6-luna"
            status = "Conta e dados apagados. Cancele qualquer assinatura restante nas configurações da Apple."
        } catch { status = error.localizedDescription }
    }
}
