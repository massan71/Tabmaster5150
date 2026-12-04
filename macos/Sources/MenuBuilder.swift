import AppKit

/// Builds the Italian menu bar. Most items forward a command to the web UI.
@MainActor
enum MenuBuilder {
    static let recentMenu = NSMenu(title: "Apri recenti")

    static func install() {
        let main = NSMenu()

        // App menu
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Informazioni su TabMaster5150", action: #selector(MenuTarget.about), keyEquivalent: "").target = MenuTarget.shared
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Impostazioni…", action: #selector(MenuTarget.web(_:)), keyEquivalent: ",").configure(cmd: "settings")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Nascondi TabMaster5150", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "Nascondi altre", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "Mostra tutte", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Esci da TabMaster5150", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        add(appMenu, title: "TabMaster5150", to: main)

        // File
        let file = NSMenu(title: "File")
        file.addItem(withTitle: "Apri…", action: #selector(MenuTarget.openDocument), keyEquivalent: "o").target = MenuTarget.shared
        let recentItem = file.addItem(withTitle: "Apri recenti", action: nil, keyEquivalent: "")
        recentItem.submenu = recentMenu
        refreshRecent()
        file.addItem(.separator())
        let search = file.addItem(withTitle: "Cerca spartiti online…", action: #selector(MenuTarget.openSearch), keyEquivalent: "f")
        search.keyEquivalentModifierMask = [.command, .shift]
        search.target = MenuTarget.shared
        file.addItem(withTitle: "Apri cartella download di TabMaster5150", action: #selector(MenuTarget.openDownloads), keyEquivalent: "").target = MenuTarget.shared
        file.addItem(.separator())
        let export = file.addItem(withTitle: "Esporta Guitar Pro…", action: #selector(MenuTarget.web(_:)), keyEquivalent: "e")
        export.keyEquivalentModifierMask = [.command, .shift]
        export.configure(cmd: "export-gp")
        file.addItem(withTitle: "Esporta PDF / Stampa…", action: #selector(MenuTarget.web(_:)), keyEquivalent: "p").configure(cmd: "print")
        file.addItem(.separator())
        file.addItem(withTitle: "Chiudi finestra", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        add(file, title: "File", to: main)

        // Edit (needed for copy/paste in text fields)
        let edit = NSMenu(title: "Modifica")
        edit.addItem(withTitle: "Annulla", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: "Ripeti", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: "Taglia", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copia", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Incolla", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Seleziona tutto", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        add(edit, title: "Modifica", to: main)

        // Playback
        let play = NSMenu(title: "Riproduzione")
        play.addItem(withTitle: "Play / Pausa", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "playpause")
        play.addItem(withTitle: "Stop", action: #selector(MenuTarget.web(_:)), keyEquivalent: ".").configure(cmd: "stop")
        play.addItem(withTitle: "Metronomo", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "metronome")
        play.addItem(withTitle: "Ripeti (loop)", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "loop")
        play.addItem(withTitle: "Allenatore di velocità…", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "speedtrainer")
        play.addItem(withTitle: "Base di accompagnamento", action: #selector(MenuTarget.web(_:)), keyEquivalent: "b").configure(cmd: "backing")
        let mix = play.addItem(withTitle: "Mixer tracce (muto / solo / volume)", action: #selector(MenuTarget.web(_:)), keyEquivalent: "m")
        mix.keyEquivalentModifierMask = [.command, .option]
        mix.configure(cmd: "mixer")
        add(play, title: "Riproduzione", to: main)

        // Tools
        let tools = NSMenu(title: "Strumenti")
        tools.addItem(withTitle: "Accordatore", action: #selector(MenuTarget.web(_:)), keyEquivalent: "t").configure(cmd: "tuner")
        tools.addItem(withTitle: "Allenamento dell'orecchio", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "eartraining")
        tools.addItem(withTitle: "Quiz sul manico", action: #selector(MenuTarget.web(_:)), keyEquivalent: "").configure(cmd: "fretquiz")
        tools.addItem(withTitle: "Diario di pratica", action: #selector(MenuTarget.web(_:)), keyEquivalent: "d").configure(cmd: "diary")
        add(tools, title: "Strumenti", to: main)

        // View
        let view = NSMenu(title: "Vista")
        view.addItem(withTitle: "Ingrandisci spartito", action: #selector(MenuTarget.web(_:)), keyEquivalent: "=").configure(cmd: "zoomin")
        view.addItem(withTitle: "Riduci spartito", action: #selector(MenuTarget.web(_:)), keyEquivalent: "-").configure(cmd: "zoomout")
        view.addItem(.separator())
        view.addItem(withTitle: "Libreria", action: #selector(MenuTarget.web(_:)), keyEquivalent: "l").configure(cmd: "library")
        view.addItem(withTitle: "Pannello Spiega", action: #selector(MenuTarget.web(_:)), keyEquivalent: "e").configure(cmd: "explain")
        let stage = view.addItem(withTitle: "Modalità palco", action: #selector(MenuTarget.web(_:)), keyEquivalent: "p")
        stage.keyEquivalentModifierMask = [.command, .shift]
        stage.configure(cmd: "stage")
        view.addItem(.separator())
        let fs = view.addItem(withTitle: "Schermo intero", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        add(view, title: "Vista", to: main)

        // Window
        let window = NSMenu(title: "Finestra")
        window.addItem(withTitle: "Riduci nel Dock", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        window.addItem(.separator())
        window.addItem(withTitle: "TabMaster5150", action: #selector(MenuTarget.showMain), keyEquivalent: "0").target = MenuTarget.shared
        add(window, title: "Finestra", to: main)
        NSApp.windowsMenu = window

        NSApp.mainMenu = main
    }

    static func refreshRecent() {
        recentMenu.removeAllItems()
        let recent = Store.shared.recent
        if recent.isEmpty {
            recentMenu.addItem(withTitle: "Nessun file", action: nil, keyEquivalent: "").isEnabled = false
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
        Lettore di tablature e spartiti per chitarra.
        Rendering e riproduzione: alphaTab (MPL-2.0), font Bravura (OFL), suoni Sonivox.

        \(AppModel.disclaimer)
        """, attributes: [.font: NSFont.systemFont(ofSize: 11)])
        NSApp.orderFrontStandardAboutPanel(options: [.credits: credits])
    }
}
