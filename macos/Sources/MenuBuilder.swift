import AppKit

/// Builds the menu bar (Italian or English). Most items forward a command to the web UI.
@MainActor
enum MenuBuilder {
    static let recentMenu = NSMenu(title: "Recent")

    static func install() {
        let main = NSMenu()

        // App menu
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: L.t("Informazioni su TabMaster5150"), action: #selector(MenuTarget.about), keyEquivalent: "").target = MenuTarget.shared
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: L.t("Impostazioni…"), action: #selector(MenuTarget.web(_:)), keyEquivalent: ",").configure(cmd: "settings")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: L.t("Nascondi TabMaster5150"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: L.t("Nascondi altre"), action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: L.t("Mostra tutte"), action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: L.t("Esci da TabMaster5150"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        add(appMenu, title: L.t("TabMaster5150"), to: main)

        // File
        let file = NSMenu(title: "File")
        file.addItem(withTitle: L.t("Apri…"), action: #selector(MenuTarget.openDocument), keyEquivalent: "o").target = MenuTarget.shared
        let recentItem = file.addItem(withTitle: L.t("Apri recenti"), action: nil, keyEquivalent: "")
        // When the menu bar is rebuilt (language change) the shared submenu is still attached
        // to the old item: AppKit throws if it is added to a second one.
        recentMenu.supermenu?.items.first { $0.submenu === recentMenu }?.submenu = nil
        recentItem.submenu = recentMenu
        refreshRecent()
        file.addItem(.separator())
        let search = file.addItem(withTitle: L.t("Cerca spartiti online…"), action: #selector(MenuTarget.openSearch), keyEquivalent: "f")
        search.keyEquivalentModifierMask = [.command, .shift]
        search.target = MenuTarget.shared
        file.addItem(withTitle: L.t("Apri cartella download di TabMaster5150"), action: #selector(MenuTarget.openDownloads), keyEquivalent: "").target = MenuTarget.shared
        file.addItem(.separator())
        let export = file.addItem(withTitle: L.t("Esporta Guitar Pro…"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "e")
        export.keyEquivalentModifierMask = [.command, .shift]
        export.configure(cmd: "export-gp")
        file.addItem(withTitle: L.t("Esporta PDF / Stampa…"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "p").configure(cmd: "print")
        file.addItem(.separator())
        file.addItem(withTitle: L.t("Chiudi finestra"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        add(file, title: L.t("File"), to: main)

        // Edit (needed for copy/paste in text fields)
        let edit = NSMenu(title: "Modifica")
        edit.addItem(withTitle: L.t("Annulla"), action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: L.t("Ripeti"), action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: L.t("Taglia"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: L.t("Copia"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: L.t("Incolla"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: L.t("Seleziona tutto"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        add(edit, title: L.t("Modifica"), to: main)

        // Playback
        let play = NSMenu(title: "Riproduzione")
        play.addItem(withTitle: L.t("Play / Pausa"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "playpause")
        play.addItem(withTitle: "Stop", action: #selector(MenuTarget.web(_:)), keyEquivalent: ".").configure(cmd: "stop")
        play.addItem(withTitle: L.t("Metronomo"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "metronome")
        play.addItem(withTitle: L.t("Ripeti (loop)"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "loop")
        play.addItem(withTitle: L.t("Allenatore di velocità…"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "speedtrainer")
        play.addItem(withTitle: L.t("Base di accompagnamento"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "b").configure(cmd: "backing")
        let mix = play.addItem(withTitle: L.t("Mixer tracce (muto / solo / volume)"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "m")
        mix.keyEquivalentModifierMask = [.command, .option]
        mix.configure(cmd: "mixer")
        add(play, title: L.t("Riproduzione"), to: main)

        // Tools
        let tools = NSMenu(title: "Strumenti")
        tools.addItem(withTitle: L.t("Accordatore"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "t").configure(cmd: "tuner")
        tools.addItem(withTitle: L.t("Allenamento dell'orecchio"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "eartraining")
        tools.addItem(withTitle: L.t("Quiz sul manico"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "fretquiz")
        tools.addItem(withTitle: L.t("Diario di pratica"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "d").configure(cmd: "diary")
        add(tools, title: L.t("Strumenti"), to: main)

        // View
        let view = NSMenu(title: "Vista")
        view.addItem(withTitle: L.t("Ingrandisci spartito"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "=").configure(cmd: "zoomin")
        view.addItem(withTitle: L.t("Riduci spartito"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "-").configure(cmd: "zoomout")
        view.addItem(.separator())
        view.addItem(withTitle: L.t("Libreria"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "l").configure(cmd: "library")
        view.addItem(withTitle: L.t("Pannello Spiega"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "e").configure(cmd: "explain")
        let stage = view.addItem(withTitle: L.t("Modalità palco"), action: #selector(MenuTarget.web(_:)), keyEquivalent: "p")
        stage.keyEquivalentModifierMask = [.command, .shift]
        stage.configure(cmd: "stage")
        view.addItem(.separator())
        let fs = view.addItem(withTitle: L.t("Schermo intero"), action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        add(view, title: L.t("Vista"), to: main)

        // Window
        let window = NSMenu(title: "Finestra")
        window.addItem(withTitle: L.t("Riduci nel Dock"), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        window.addItem(.separator())
        window.addItem(withTitle: "TabMaster5150", action: #selector(MenuTarget.showMain), keyEquivalent: "0").target = MenuTarget.shared
        add(window, title: L.t("Finestra"), to: main)
        NSApp.windowsMenu = window

        NSApp.mainMenu = main
    }

    static func refreshRecent() {
        recentMenu.removeAllItems()
        let recent = Store.shared.recent
        if recent.isEmpty {
            recentMenu.addItem(withTitle: L.t("Nessun file"), action: nil, keyEquivalent: "").isEnabled = false
            return
        }
        for path in recent {
            let item = recentMenu.addItem(withTitle: (path as NSString).lastPathComponent, action: #selector(MenuTarget.openRecent(_:)), keyEquivalent: "")
            item.target = MenuTarget.shared
            item.representedObject = path
        }
    }

    private static func add(_ menu: NSMenu, title: String, to main: NSMenu) {
        menu.title = title
        let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        item.submenu = menu
        main.addItem(item)
    }
}

extension NSMenuItem {
    /// Points the item at MenuTarget.web(_:) with a web command.
    func configure(cmd: String) {
        target = MenuTarget.shared
        representedObject = cmd
    }
}

@MainActor
final class MenuTarget: NSObject {
    static let shared = MenuTarget()

    @objc func web(_ sender: NSMenuItem) {
        guard let cmd = sender.representedObject as? String else { return }
        AppModel.shared.showMainWindow()
        AppModel.shared.sendMenu(cmd)
    }
    @objc func openDocument() { AppModel.shared.showOpenPanel() }
    @objc func openSearch() { AppModel.shared.openSearch(query: "") }
    @objc func openDownloads() { NSWorkspace.shared.open(Store.shared.downloadsDir) }
    @objc func showMain() { AppModel.shared.showMainWindow() }
    @objc func openRecent(_ sender: NSMenuItem) {
        if let p = sender.representedObject as? String { AppModel.shared.open(URL(fileURLWithPath: p)) }
    }
    @objc func about() {
        let credits = NSAttributedString(string: """
        \(L.t("Lettore di tablature e spartiti per chitarra."))
        \(L.t("Rendering e riproduzione: alphaTab (MPL-2.0), font Bravura (OFL), suoni Sonivox."))
        \(L.t("Software libero con licenza GPL-3.0."))

        \(AppModel.disclaimer)
        """, attributes: [.font: NSFont.systemFont(ofSize: 11)])
        NSApp.orderFrontStandardAboutPanel(options: [.credits: credits])
    }
}
