/**
 * The texts of the game client (client/), in English. `{{name}}` is filled in by the code; a key ending in `_one`
 * or `_other` is a plural, chosen by `count`.
 */
export const client = {
    app: {
        loading: "Loading...",
        unreachable: "Cannot reach the server: {{error}}",
        preferencesNotSaved: "Your settings could not be saved to your account",
    },
    error: {
        unreachable: "Cannot reach the server",
    },
    common: {
        close: "Close",
        website: "Back to the website",
        websiteConfirm: "Leave the game and go back to the website?",
        cancel: "Cancel",
        yes: "Yes",
        no: "No",
        nobody: "nobody",
        none: "none",
        unknownPlayer: "?",
        /** "2 Apicopter": how many of a unit or building */
        count: "{{count}} {{name}}",
        /** Between the items of a list */
        separator: ", ",
    },

    /** The in-game help (archive/com/Lang.hx MODULES, IGH_MODULES, ISLAND_CARACS, TABS, …) */
    help: {
        screen: {
            map: { title: "Map", text: "See every island of the archipelago, send fleets and launch attacks." },
            isle: { title: "Island", text: "Go back to your island, build new buildings or units." },
            research: { title: "Inventions", text: "Arrange the order in which your technologies are researched." },
            chat: { title: "Diplomacy", text: "Get to know your opponents, or negotiate secret pacts with them." },
        },
        island: {
            population: {
                title: "Population",
                text: "The more inhabitants, the faster your buildings and units are built.",
            },
            food: { title: "Food", text: "Raise it to make your population grow." },
            attack: { title: "Attack", text: "The damage each inhabitant deals to enemy units during an attack." },
            defense: { title: "Defence", text: "Each point adds 10 life to every inhabitant." },
        },
        tab: {
            activity: { title: "Events", text: "Keep up with what happened on this island lately." },
            ship: { title: "Unit construction", text: "Choose one or more units to build." },
            queue: { title: "Yard", text: "What is waiting to be built on this island." },
        },
        bar: {
            units: "Number of units",
            settings: "Settings",
            material: "Material",
            ether: "Ether",
            cycle: "Time left before the next cycle",
        },
        yardCancel: {
            title: "Cancel",
            refund: "Get back all the resources spent.",
            group: "Shift+click to cancel the whole group.",
        },
        fleetMode: {
            oneWay: {
                title: "One way",
                text: "Your fleet goes to the island and comes back if the island is occupied.",
            },
            round: {
                title: "Continuous attack",
                text: "Your fleet keeps going to the island as long as it is occupied.",
            },
            autoDrop: {
                title: "Automatic landing",
                text: "A unit of the fleet with colonisation lands on the destination island by itself, if nobody holds it.",
            },
        },
    },

    /** The settings panel (archive/com/Lang.hx PARAM_SECTION and PARAMS) */
    settings: {
        title: "Settings",
        close: "Close the settings",
        giveUp: "Give up",
        giveUpConfirm: "Give up? You leave the game for good; your islands stay as they are.",
        escHint: "Esc opens and closes this panel. The settings are kept in this browser.",
        section: {
            general: "General",
            island: "Island",
            map: "Map",
            diplomacy: "Diplomacy",
            changes: "Changes from the original",
            game: "Game",
        },
        setting: {
            inGameHelp: "Show the in-game help",
            fastLinks: "Show quick links to the islands nearby",
            fastLinksOwnOnly: "Quick links to my own islands only",
            technologyMask: "Hide the buildings and units of unknown technologies",
            stackShips: "Stack the units in the yard",
            yardTotalTime: "Show the total time of the yard",
            islandInfoOnMap: "Show the island names on the map",
            unitLifeOnMap: "Show the life of the units on the map",
            chatTime: "Show the time of the messages",
            chatName: "Show the name of the sender",
            chatChannel: "Show who reads the messages",
            selectionOnTop: "Show the selected tile over the buildings",
            showUnavailable: "Show the buildings and units whose building is missing",
        },
    },

    /** How long something takes */
    time: {
        long: "{{h}}h {{m}}m {{s}}s",
        hours: "{{n}}h",
        minutes: "{{n}}m",
        seconds: "{{n}}s",
    },

    /** Why a construction cannot be ordered */
    lack: {
        building: "Needs a {{building}}",
        technology: "Needs the {{technology}} technology",
        missing: "Missing {{resources}}",
        material: "{{count}} material",
        ether: "{{count}} ether",
        and: "{{first}} and {{second}}",
        unique: "Already built",
        yardFull: "The yard is full",
        unitLimit: "Unit limit reached",
        population: "Not enough population",
        needsGeyser: "Must stand on an ether geyser",
        notOnGeyser: "Cannot be built on an ether geyser",
    },

    /** What a building brings, in its hint */
    effect: {
        stat: {
            food: "food",
            attack: "attack",
            defense: "defence",
            view: "view",
            material: "material per cycle",
            ether: "ether per cycle",
            research: "research speed",
            units: "unit limit",
        },
        total: "{{amount}} {{stat}}",
        base: "base",
        buildings: "{{count}} × {{building}}",
        perIsland: "One per island.",
        largest: "Only the island's largest view counts.",
        perPlayerOwned: "Counts once per player: you have one already, another adds nothing.",
        perPlayer: "Counts once per player, however many you build.",
    },

    /** The hint of a building or a ship */
    construction: {
        /** archive/com/Lang.hx SHIP_CAR */
        stat: { structure: "Structure", attack: "Attack", armour: "Armour", speed: "Speed", range: "Range" },
        /** Before what it lacks to start: it can be ordered all the same */
        waits: "Waits in the yard until it can start:",
    },

    /** The island screen and its panel */
    island: {
        nextInhabitant: "Next inhabitant:",
        paused: "Paused",
        waiting: "Waiting",
        cancelConstruction: "Cancel {{name}}",
        shipsPerOrder: "Ships per order",
        totalTime: "Total time: {{time}}",
        tab: { activity: "Activity", ship: "Ships", queue: "Yard" },
        goTo: "Go to {{name}}",
        nearby: "Islands nearby",
        outOfSight: "Out of sight. Last seen {{age}} ago",
    },

    /** A building's details */
    building: {
        destroy: "Destroy",
        confirmQuestion: "Destroy the {{name}}?",
        confirmDestroy: "Yes, destroy",
        keep: "Keep it",
    },

    /** The fleet panel */
    fleet: {
        title: "Fleet",
        targets: "Targets",
        send: "send",
        land: "land",
        back: "back",
        previous: "Previous fleet",
        next: "Next fleet",
        strikeFirst: "Strike first {{target}}",
        scrapTitle: "Scrap units",
        scrapText_one: "Scrap {{count}} unit? Nothing is refunded.",
        scrapText_other: "Scrap {{count}} units? Nothing is refunded.",
        landTitle: "Landing",
        landText: "Land the selected colonists on this island?",
        cancelMoveTitle: "Cancel the move",
        cancelMoveText: "Are you sure?",
        sendTitle: "Send the fleet",
        sendNoReturn: "You will not be able to call this fleet back: you do not own the island it leaves from.",
    },

    /** The bottom bar and the end of the game */
    overlay: {
        income: "{{income}}/cycle",
        cycle: "Cycle",
        gameOver: "The game is over",
        winner: "{{name}} wins the game.",
        leaveForResults: "Leave the game and see the results?",
        results: "Results",
        stay: "Stay",
        /** The tabs of the phone's bottom bar */
        tabMap: "Map",
        tabIsle: "Isle",
        tabResearch: "Research",
        tabChat: "Chat",
        /** The handle of the island's board on a phone */
        board: "Board",
        /** The grip that resizes a bottom sheet */
        sheetSize: "Resize the panel",
    },

    /** The research screen */
    research: {
        close: "Close",
        /** The card of a technology on a phone: move it in the queue */
        earlier: "Earlier",
        later: "Later",
        loadPreset: "Load preset",
        savePreset: "Save preset",
        loadHint: "Load the order of the technologies",
        saveHint: "Save the order of the technologies",
        tooManyPresets: "Too many saved orders. Delete one to save again.",
        saveTitle: "Save the order",
        loadTitle: "Load an order",
        name: "Name",
        save: "Save",
        delete: "Delete {{name}}",
        switchOn: "Switch on {{name}}",
        switchOff: "Switch off {{name}}",
    },

    /** The diplomacy screen */
    chat: {
        messages: "Messages",
        message: "Message",
        placeholder: "enter your text here",
        writeTo: "Write to {{name}}",
        readers: "To {{names}}",
        writeToHint: "Write to {{name}} (ctrl+click: only them, or everyone)",
        stopWritingHint: "Stop writing to {{name}} (ctrl+click: only them, or everyone)",
        frags_one: "{{count}} frag",
        frags_other: "{{count}} frags",
        report: "Report this message to the admins",
        reportReason: "Why do you report this message of {{name}}?",
        reported: "The message is reported to the admins.",
    },

    /** Game events, as lines of the chat log (archive/web/src/GEvent.hx) */
    events: {
        frag: "{{player}} killed {{victim}}",
        isleRazed: "{{player}} razed an island of {{victim}}",
        isleWon: "{{player}} took {{island}}",
        giveUp: "{{player}} gave up",
    },

    /** Before the game starts, and the text that scrolls at the top (Inter.hx initScrollText, Lang.hx) */
    status: {
        chooseIsland: "Choose a start island.",
        placeTownhall: "Click where your townhall will stand.",
        waiting: "Waiting for new players: game paused.",
        gameEnd: "End of the game",
        started: "This game has already started.",
        joinTitle: "Join the game",
        yourName: "Your name",
        race: "Race: Skatch",
        join: "Join",
        startNow: "Start now",
        startHint: "Start the game with the players it has, once every one of them has an island",
        cancel: "Cancel the game",
        cancelConfirm: "Cancel this game? Its players will be told.",
        leave: "Leave the game",
    },

    /** The war panel: what happened on the island (archive/client/jeu/src/inter/pan/War.hx) */
    war: {
        nothingYet: "Nothing happened yet",
        nothing: "Nothing happened.",
        report: "Report",
        lost: "{{name}} lost {{what}}.",
        inhabitants_one: "{{count}} inhabitant",
        inhabitants_other: "{{count}} inhabitants",
        lostInhabitants: "{{name}} lost {{people}}.",
        lostInhabitantsDamage: "{{name}} lost {{people}} ({{damage}} damage).",
        theAttacker: "The attacker",
        theIsland: "The island",
        aPlayer: "A player",
        aPlayerLower: "a player",
        deals: "{{name}} deals {{damage}} damage.",
        defenceDeals: "The defence deals {{damage}} damage.",
        buildingsLost: "The buildings lost {{damage}} structure points.",
        airPhase: "Air phase",
        groundPhase: "Ground phase",
        archimortar: "Archimortar",
        attacks: "{{name}} attacks!",
        colonisation: "Colonisation",
        takesControl: "{{name}} takes control of the island!",
        defeat: "Defeat",
        lostControl: "{{name}} lost control of the island!",
        razedBy: "It was razed by {{name}}.",
        famine: "Famine",
        starved: "An inhabitant starved.",
        shipFinished: "Ship finished",
        shipReady: "{{ship}} is ready.",
        buildingFinished: "Building finished",
        buildingWorking: "The {{building}} is working.",
    },

    /** The report of an attack */
    fight: {
        title: "Attack report",
        close: "Close the report",
        attacker: "Attacker",
        defender: "Defender",
        attackerDamage: "Damage by the attacker",
        defenderDamage: "Damage by the defending ships",
        towerDamage: "Damage by towers and inhabitants",
        attackerLosses: "Ships lost by the attacker",
        defenderLosses: "Ships lost by the defender",
        buildingDamage: "Damage to buildings",
        buildingLosses: "Buildings destroyed",
        populationLosses: "Inhabitants killed",
        loading: "Loading the fight...",
        replayButton: "Replay the fight",
        loadingReplay: "Loading the replay...",
        unit: "{{name}} #{{id}}",
        unknownUnit: "unit #{{id}}",
        aBuilding: "a building",
        inhabitants: "the inhabitants",
        stakes: "the stakes",
        hits: "{{source}} hits {{target}} for {{damage}}",
        infects: "{{source}} infects {{target}}",
        destroyed: "Destroyed: {{names}}",
    },

    /** The fight replay */
    replay: {
        title: "Fight replay",
        replay: "Replay",
        pause: "Pause",
        play: "Play",
        next: "Next step",
        end: "Skip to the end",
        speed: "Speed",
        step: "Step {{step}} / {{total}}",
    },

    /** The world map */
    map: {
        cancel: "Cancel",
    },
};
