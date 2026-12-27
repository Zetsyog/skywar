import { BuildingCategory, BuildingType, ShipCapacityType, ShipStatus, ShipType, Technology } from "../../data.ts";
import type { ConstructionText, TechnologyText } from "../texts.ts";

const T = Technology;

/**
 * The texts of the game itself, in English: what the rules call each building, unit, capacity and technology.
 * Read them with the functions of lang.ts (constructionName, technologyText, …), which take the player's language.
 */
export const game = {
    /**
     * Race0 building names, descriptions and flavour texts, translated from `Lang.BUILDING`, `Lang.IGH_BUILDING`
     * and `Lang.FLAVOUR_BUILDING` in archive/com/Lang.hx. The numbers are the original's, even where its tables
     * differ (Canon).
     * TODO(race1): Race1
     */
    building: {
        [BuildingType.TOWNHALL]: {
            name: "Palace",
            description: "The main building of your civilisation. Gives 5 food and 7 material per cycle.",
            flavour:
                "The governor lives in a lavish palace, from which he rules the island. It is the Skatchs' most precious building: if it is destroyed, no order can be given any more.",
        },
        [BuildingType.QUARRY]: {
            name: "Quarry",
            description: "Produces 4 material every cycle.",
            flavour:
                "The Skatchs use the ores in the ground of the islands to build their houses and their machines. In this field, digging a bigger hole than the others soon proved the most efficient solution.",
        },
        [BuildingType.FIELD]: {
            name: "Field",
            description: "Gives 2 food.",
            flavour:
                "The Skatchs grow great quantities of gründ, the only cereal allergic to water. Their fields are cleverly waterproofed with gigantic hoops.",
        },
        [BuildingType.WEAVER]: {
            name: "Weaver",
            description: "Allows Drakkars (1/2), Balloons, Bombers, Mires and Atlases (1/2).",
            flavour:
                "Canvas is a traditional material of the Skatch civilisation. Weavers draw fibres from the island's soil and braid them into a dense, tough canvas that ether cannot get through.",
        },
        [BuildingType.WORKSHOP]: {
            name: "Workshop",
            description: "Allows Apicopters, Drakkars (1/2) and Harpies (1/2).",
            flavour:
                "The workshop is the place of every experiment. The Skatchs' first flying machines are made here. They are usually cheap and unreliable.",
        },
        [BuildingType.PUMP]: {
            name: "Pump",
            description: "Produces 1 ether every cycle. Stands on an ether geyser.",
            flavour: "Pumps inflate balloon-type flying machines. They can only be built over a natural ether geyser.",
        },
        [BuildingType.BARRACKS]: {
            name: "Barracks",
            description: "Island attack +1, unit limit +2. Allows Harpies (1/2) and Condors (1/2).",
            flavour:
                "Barracks train your people to withstand an invasion. When an attack comes, the barracks' sirens sound the alarm.",
        },
        [BuildingType.WATCH_TOWER]: {
            name: "Watch tower",
            description: "View range 300. Friendly fleets travelling to this island are 30% faster.",
            flavour:
                "Scouts are too often at the mercy of the weather or of the neighbours' mood. Better still to watch... from afar.",
        },
        [BuildingType.SCHOOL]: {
            name: "School",
            description: "Research time −25% (does not stack).",
            flavour:
                "The school trains a great many young Skatchs who will become scientists later. So many scientists may seem useless, but a scientist dies fast, very fast...",
        },
        [BuildingType.UNIVERSITY]: {
            name: "University",
            description: "Research time −40% (does not stack).",
            flavour:
                "Nearly all universities were destroyed in May 2068 by the Great Skatch. After his death, some soon understood that the more years of study a scientist has, the less likely he is to die early.",
        },
        [BuildingType.LABORATORY]: {
            name: "Laboratory",
            description: "Research time −10% (stacks).",
            flavour: "A laboratory explosion often heralds a new technology, deadly for our armies.",
        },
        [BuildingType.FARM]: {
            name: "Farm",
            description: "Gives 3 food.",
            flavour:
                "Ovidron herds refuse to eat raw gründ. Most of the farmers' work is inventing ever more creative recipes to win their livestock over.",
        },
        [BuildingType.WINDMILL]: {
            name: "Windmill",
            description: "Each Field gives 2 more food.",
            flavour:
                "Once ground, gründ is extremely volatile. It must at once be stored in canvas bags or carried to the palace through a gründ pipeline.",
        },
        [BuildingType.CANON]: {
            name: "Canon",
            description: "Deals 15 damage during air attacks.",
            flavour: "Skatch gunners are handpicked: they can knock down a cormouette at over 100 m.",
        },
        [BuildingType.FIRE_STATION]: {
            name: "Fire station",
            description: "Repairs 1 structure point of each of your buildings every cycle.",
            flavour:
                "At first, firemen only pulled out the tochons stuck in ether wells. The recent wars showed they have other uses...",
        },
        [BuildingType.FACTORY]: {
            name: "Factory",
            description: "Allows Condors (1/2), Atlases (1/2) and Ghosts. Ships take 10% less time to build.",
            flavour:
                "The factory has a foundry to cast large metal parts. Inside the work block, the temperature often goes over 50°.",
        },
        [BuildingType.YELLER]: {
            name: "Yeller",
            description: "Deals 35 damage during air attacks.",
            flavour:
                "By firing concentrated jets of ether at a high enough pressure, a powerful explosion can be set off on impact.",
        },
        [BuildingType.ARCHIMORTAR]: {
            name: "Archimortar",
            description: "Deals 30 damage per cycle to the nearest enemy island (range 300).",
            flavour:
                "The archimortar is the fruit of years of experience in bad neighbourliness. Though a little noisy, it will quickly bring a final and lasting peace to the archipelago.",
        },
        [BuildingType.FOUNDRY]: {
            name: "Foundry",
            description: "Produces 2 material every cycle. Stands on an ether geyser.",
            flavour: "Heats ether to over 500°.",
        },
        [BuildingType.BUNKER]: {
            name: "Bunker",
            description: "Island defence +3.",
            flavour:
                "The Stueling curve (after the famous Skatch strategist, author of 'Painless Defeat') shows that during a raid, the odds of survival are inversely proportional to the height of the houses.",
        },
        [BuildingType.ARCHITECT]: {
            name: "Architect",
            description: "Buildings take 30% less time to build, ships 20% less.",
            flavour:
                "Surprisingly, sketching the future building first avoids the delays caused by a floor laid in place of a ceiling.",
        },
        [BuildingType.FORT]: {
            name: "Fort",
            description: "Island defence +4. Deals 60 damage during air attacks.",
            flavour:
                "A true moustached man knows it is always best to stay cool, behind a metre of steel and a few cannons.",
        },
    } satisfies Partial<Record<BuildingType, ConstructionText>>,

    /**
     * Race0 ship names, translated from `Lang.SHIP` in archive/com/Lang.hx
     * TODO(race1): Race1
     */
    ship: {
        [ShipType.APICOPTER]: "Apicopter",
        [ShipType.DRAKKAR]: "Drakkar",
        [ShipType.BALLOON]: "Balloon",
        [ShipType.BOMBER]: "Bomber",
        [ShipType.HARPIE]: "Harpie",
        [ShipType.MIRE]: "Mire",
        [ShipType.CONDOR]: "Condor",
        [ShipType.ATLAS]: "Atlas",
        [ShipType.GHOST]: "Ghost",
        [ShipType.GAIA]: "Gaia",
    } satisfies Partial<Record<ShipType, string>>,

    /** Names of the ship capacities (archive/com/Lang.hx SHIP_CAPACITY) */
    capacity: {
        [ShipCapacityType.INITIATIVE]: "Initiative",
        [ShipCapacityType.RAID]: "Assault",
        [ShipCapacityType.BOMB]: "Bomber",
        [ShipCapacityType.MULTI]: "Multi",
        [ShipCapacityType.COLONIZATION]: "Colonisation",
        [ShipCapacityType.STEALTH]: "Stealth",
        [ShipCapacityType.SENTINEL]: "Sentinel",
        [ShipCapacityType.SCOUT]: "Scout",
        [ShipCapacityType.REGENERATION]: "Regeneration",
        [ShipCapacityType.CORROSIVE]: "Corrosive",
        [ShipCapacityType.REPARTITION]: "Repartition",
        [ShipCapacityType.PACK]: "Pack",
        [ShipCapacityType.AURA]: "Every unit of the fleet gains Pack",
        [ShipCapacityType.FLEET_TARGET]: "Targeting",
    } satisfies Record<ShipCapacityType, string>,

    /** A capacity shown with its number (archive/com/Lang.hx getShipCapacity) */
    capacityWithNumber: "{{name}}({{n}})",

    /** Name and effect of the lasting statuses of a unit (archive/com/Lang.hx SHIP_STATUS, SHIP_STATUS_DESC) */
    shipStatus: {
        [ShipStatus.POISON]: { name: "Acid", description: "Your unit loses one structure point each turn." },
        [ShipStatus.PARASITE]: { name: "Parasite", description: "Your unit loses 50% of its speed." },
    } satisfies Record<ShipStatus, ConstructionText>,

    /**
     * What each building category targets, translated from `Lang.BUILDING_TYPE_DESC` in archive/com/Lang.hx,
     * with a short name for the target priorities of a fleet
     */
    buildingCategory: {
        [BuildingCategory.RESOURCE]: {
            name: "Resources",
            description: "the buildings that produce material and ether",
        },
        [BuildingCategory.FOOD]: { name: "Food", description: "the buildings that produce food" },
        [BuildingCategory.CONSTRUCTION]: {
            name: "Construction",
            description: "the buildings used to build units",
        },
        [BuildingCategory.TECHNO]: { name: "Research", description: "the buildings that speed up research" },
        [BuildingCategory.DEFENSE]: {
            name: "Defence",
            description: "the offensive buildings, and the buildings that add to the island's attack or defence",
        },
        [BuildingCategory.POPULATION]: { name: "Population", description: "the island's inhabitants" },
        [BuildingCategory.MAIN]: { name: "Townhall", description: "the seat of the enemy commander" },
        [BuildingCategory.SPECIAL]: {
            name: "Special",
            description: "the repair buildings, and the buildings that give particular bonuses",
        },
    } satisfies Record<BuildingCategory, ConstructionText>,

    /**
     * Technology names, effects and stories, translated from `Lang.RESEARCH`, `Lang.IGH_RESEARCH` and
     * `Lang.FLAVOUR_RESEARCH` in archive/com/Lang.hx. The Dangren unit names are the original's.
     */
    technology: {
        // RACE0
        [T.PARACHUTE]: {
            name: "Parachute",
            description: "Your Apicopters gain the Colonisation capacity.",
            story: "Most Skatch aircraft cannot land properly on islets, so the survival of the pilots soon came before that of the machines.",
        },
        [T.FORTIFIED_CLOTH]: {
            name: "Fortified cloth",
            description: "Balloons, Bombers, Mires and Atlas gain 1 armour.",
            story: "Metal reinforcements make balloons a little heavier, but they are the best way through the clouds of migrating pik-piks.",
        },
        [T.SHIELDS]: {
            name: "Side shields",
            description: "Your Drakkars gain 30 structure and 1 armour.",
            story: "Side shields were the first military improvement of Skatch aircraft, during the great civil wars more than 200 years ago.",
        },
        [T.MILITARY_SERVICE]: {
            name: "Military service",
            description: "+1 attack and +1 defence on all your islands.",
            story: "Every Skatch citizen must be able to protect the governor until death!",
        },
        [T.HELICE]: {
            name: "Double propeller",
            description: "Your aircraft gain 20 speed, and Apicopters 100.",
            story: "The double propeller let us reach archipelagos never explored. In the short run, it cost a lot of fingers.",
        },
        [T.CANON_POWDER]: {
            name: "Gunpowder",
            description: "Lets you build the Fort, the Canon, the Bomber and the Archimortar.",
            story: "After moustaches and steel, gunpowder is the favourite subject of Skatch poetry: songs to the 'hurricane dust' are countless.",
        },
        [T.FLEXIBLE_PISTON]: {
            name: "Flexible pistons",
            description: "Condors, Harpies and Gaias gain 100 speed.",
            story: "Flexible pistons are virtually unbreakable: fewer breakdowns in flight, the longest and most dangerous to repair, and shorter flights (and falls).",
        },
        [T.ACIETHER]: {
            name: "Aciether",
            description: "Condors, Ghosts and Gaias gain 3 armour.",
            story: "Mixing their beloved heavy metals with micro-bubbles of ether, the Skatchs invented an ultra-light, tough steel for their hulls.",
        },
        [T.NAPALMIEL]: {
            name: "Napalmiel",
            description: "Your Atlas gain the Bomb(50) capacity.",
            story: "Flamebees make a honey that boils forever. It is so flammable that exploding hives are the first cause of death among young Skatch farmers.",
        },
        [T.RESTORE]: {
            name: "Restoration",
            description: "Your Workshops repair 5 structure of an aircraft each cycle.",
            story: "Aircraft that manage to land after a battle get a mechanical spa at the workshop; the others fall forever into the limbo of Sky.",
        },
        [T.VRILLE]: {
            name: "Drill",
            description: "Quarries take 50% less time to build.",
            story: "Apicopter looping contests showed how well they drill. Modified Apicopters dug the quarries, then the drill was invented.",
        },
        [T.LENS]: {
            name: "Lens",
            description: "Mires gain 20 damage and the Repartition capacity.",
            story: "By focusing the sun's rays, Mires make a scorching beam that pierces any armour.",
        },
        [T.SEWING_MACHINE]: {
            name: "Sewing machine",
            description: "Balloons, Bombers, Mires, Atlas and Drakkars take 30% less time to build.",
            story: "Sewing machines multiplied the output of the Skatch weavers.",
        },
        [T.FERTILIZER]: {
            name: "Ethereal fertilizer",
            description: "Your Fields produce 2 more food.",
            story: "Liquid ether poured back into the soil doubles the quarterly harvests of gründ.",
        },
        [T.TRACTOR]: {
            name: "Tractor",
            description: "Your Fields produce 4 more food.",
            story: "Thanks to its weight, the tractor packs the soil where gründ is sown: just drive around the fields for hours.",
        },
        [T.BOMBING_TACTIC]: {
            name: "Tactical bombing",
            description: "Adds a 60% target to your attack priorities.",
            story: "In battle everybody runs, shoots and shouts, and nobody knows what to hit. Tactical bombing means agreeing on the target first.",
        },
        [T.COMMUNICATION]: {
            name: "Communication",
            description: "+30 maximum units.",
            story: "Radio lets generals command their troops without shouting, or teaching them which pigeons not to eat.",
        },
        [T.MARTIAL_LAW]: {
            name: "Martial law",
            description: "+2 attack for all units, but buildings take 25% longer to build.",
            story: "Martial law means: women and children first... to the front line!",
        },
        [T.STRETCH_SAIL]: {
            name: "Stretch sail",
            description: "Drakkars gain 100 speed.",
            story: "Folded in four, sails four times bigger fit on a Drakkar, to make the most of the Sky breeze.",
        },
        [T.GEOLOGY]: {
            name: "Geology",
            description: "Quarries bring 1 more material each cycle.",
            story: "A little research gets more material out of fewer tunnels. Handy, and the neighbours' buildings sink less often.",
        },
        [T.ASTRONOMY]: {
            name: "Astronomy",
            description: "Apicopters, Drakkars, Balloons, Bombers and Harpies gain 100 range.",
            story: "Steering by the stars, the Skatchs reach islets they cannot see from where they leave.",
        },
        [T.ETHERAL_PROPULSION]: {
            name: "Ethereal propulsion",
            description: "Lets you build Ghosts at the Factory.",
            story: "Enough ether in a closed space sends some aircraft much faster and farther than their pilot would like.",
        },
        [T.ETHERODUC]: {
            name: "Etheroduct",
            description: "Pumps bring 1 more ether each cycle.",
            story: "A central pumping network brings the losses of ether extraction down to nothing.",
        },
        [T.CUBIC_FUSION]: {
            name: "Cubic fusion",
            description: "Atlas and Mires gain 100 speed. Lets you build Gaias.",
            story: "A perfect cube of metal starts breaking down its own atoms, releasing enough energy to move huge aircraft.",
        },
        [T.ROYAL_CHIMNEY]: {
            name: "Imperial chimney",
            description: "Your townhall spends 1 ether each cycle to produce 3 material.",
            story: "The chimney must stand inside the palace: the governor would not bear a building higher than his home.",
        },
        [T.VARNISH]: {
            name: "Honeycomb varnish",
            description: "All your aircraft gain 10 structure and are immune to parasites.",
            story: "Flamebee honey makes a very sticky varnish that strengthens the hulls of Skatch aircraft.",
        },
        [T.WINCH]: {
            name: "Winch",
            description: "Your Balloons and Bombers fly as far and as fast as the best unit of their fleet.",
            story: "Balloons go where the wind takes them, which is not very military. Winches keep the fleet together.",
        },
        [T.PILLAGE]: {
            name: "Pillage",
            description: "When you raze a building, you gain 25% of its price in resources.",
            story: "Bringing back souvenirs from every battle, Skatch soldiers ended up feeding the building sites with all kinds of resources.",
        },
        [T.MISSILE]: {
            name: "Clairvoyant missile",
            description: "Condors and Ghosts gain 5 attack.",
            story: "Skatch clairvoyant missiles are said to know where you will turn before you even signal.",
        },
        [T.INVASION]: {
            name: "Invasion",
            description:
                "Each time a fleet of yours destroys an enemy townhall or temple, you take the island at once with a Fort and one inhabitant.",
            story: "Young Skatchs build little forts and play war. The best defended ones win prizes.",
        },
        [T.DIVINE_HARPOON]: {
            name: "Divine harpoon",
            description: "Your Apicopters and Drakkars gain 3 attack.",
            story: "Very hard and very pretty bones found inside dead Polpides, pointing at their own organs, make fine harpoons.",
        },
        [T.MISSILE_STRAWMAN]: {
            name: "Missile scarecrow",
            description: "Your Fields do 2 × 10 damage at each attack.",
            story: "The corbecs were wiped out long ago: the many mechanical Skatch scarecrows needed a new job.",
        },
        [T.ESCORT]: {
            name: "Escort",
            description: "For each non-Apicopter unit you build, an Apicopter appears too (it uses 1 inhabitant).",
            story: "Saving on scraps, Skatch engineers sometimes build a small Apicopter on the side of the main project.",
        },
        // RACE1
        [T.DANGREN_HERITAGE]: {
            name: "Dangren heritage",
            description: "You get 200 material.",
            story: "After studying the stone of Ismaar, the oracle and his priests will reveal the secret of spontaneous generation.",
        },
        [T.ADV_SCULPTOR]: {
            name: "Advanced sculpture",
            description: "Lets you build Dragons and Goliaths.",
            story: "The most skilled sculptors can bring frightful automatons to life.",
        },
        [T.TRANSLUCID_PAPER]: {
            name: "Translucent paper",
            description: "Piranhas gain the Stealth capacity.",
            story: "Ether paper turns half transparent under a varnish of ortimore, a shy plant that only grows when nobody looks.",
        },
        [T.RAZOR_FIN]: {
            name: "Razor fins",
            description: "Piranhas gain 3 attack.",
            story: "With sharpened fins, piranhas leave deep furrows in enemy buildings and aircraft as they slip past the defences.",
        },
        [T.PILON]: {
            name: "Pestle",
            description: "Hoplites gain the Bomb(20) capacity.",
            story: "After hours of flight, Hoplites are glad to do what they do best: not flying.",
        },
        [T.ETHERAL_FIST]: {
            name: "Ether fist",
            description: "Golems, Hoplites and Goliaths gain 10 damage.",
            story: "'When the golems fell on our city, it was a chaos of flying fists ripping our houses open, like smoking, screaming meteorites.'",
        },
        [T.ZORETH_STONE]: {
            name: "Stone of Zoreth",
            description: "Your research takes 25% less time.",
            story: "The stone of Zoreth holds no secret of Dangren technology, but it is a dictionary of the dialects, which makes the other stones easier to read.",
        },
        [T.GRANIT_SKIN]: {
            name: "Granite skin",
            description: "Golems, Hoplites and Goliaths gain 3 armour.",
            story: "Overheating golems right after breathing life-ether into them makes them tougher against the worst blows.",
        },
        [T.RECYCLE]: {
            name: "Recycling",
            description: "When you demolish one of your buildings, you get all its resources back.",
            story: "Dangrens do not like to throw things away: they know they live on a floating islet whose resources do not grow back.",
        },
        [T.FIRE_BREATH]: {
            name: "Fire breath",
            description: "Dragons gain the Repartition capacity.",
            story: "Sheaves of flame are not picky: if enemy aircraft are bunched together, it is carnage.",
        },
        [T.CONCLAVE_AID]: {
            name: "Conclave grant",
            description: "Each time a research is completed, you gain 40 material and 40 ether.",
            story: "As the young forsook the crystals, the conclave's sages paid a grant for every crystal study brought to its end.",
        },
        [T.FOSSIL_SEED]: {
            name: "Fossil seed of Arcadia",
            description: "Forests take half the time to build.",
            story: "This seed comes from Arcadia, the land of the Dangrens, said to cover the whole sky so that nobody can fall from it.",
        },
        [T.BREEDING]: {
            name: "Breeding",
            description: "All your islands gain 3 food.",
            story: "The prophet Ismaar forbids all meat but the tochon, which is pure, and its head is one of the three sacred foods.",
        },
        [T.STAKES]: {
            name: "Stinging stakes",
            description: "Your islands do 5 damage to every enemy aircraft at the end of a fight.",
            story: "The stakes push enemies back with the clouds of micro-fleas that live on them.",
        },
        [T.GRAVEYARD]: {
            name: "Graveyard",
            description: "When one of your units is destroyed in a fight, you gain 20% of its cost in ether.",
            story: "Properly buried, dead sculptures and ethereal creatures give back a little ether at the surface of their grave a few days later.",
        },
        [T.POROUS_MARBLE]: {
            name: "Porous marble",
            description: "Hoplites and Goliaths gain 100 speed and lose 15 structure.",
            story: "Letting air flow through golems weakens them but lowers their drag. Most golems enjoy it; few know the risks.",
        },
        [T.STEROID_OAT]: {
            name: "Anabolic oats",
            description: "Summoned troops gain 20 structure.",
            story: "Maoïs strengthens bodies, but ethereal creatures cannot eat it as it is: the priests hide it in a brandy of sparkling pears.",
        },
        [T.MARTIAL_ART]: {
            name: "Martial art",
            description: "Your Dojos gain 3 attack; Hydrons and Skywalkers gain 3 attack.",
            story: "Dangrens must learn to defend themselves: every Sunday noon, they stop praying for two long and boring hours at the Dojo.",
        },
        [T.TELESCOPIC_SPEAR]: {
            name: "Telescopic spear",
            description: "Hydrons gain the Initiative capacity.",
            story: "Hydron pilots handle the telescopic spear best: unfolded, it reaches 6 metres.",
        },
        [T.HARE_POTION]: {
            name: "Spicy potion",
            description: "Hydrons, Venefikts, wandering Gorgres and giant Gorgres gain 100 speed.",
            story: "Ethereal creatures have weak stomachs: one drop, and the animal must hurry to the nearest island to relieve itself.",
        },
        [T.POISON_CLAWS]: {
            name: "Poisoned claws",
            description: "Wandering Gorgres gain 5 attack and the Corrosive capacity.",
            story: "Gorgre claws grow 20 centimetres a night and secrete poison once adult. Well trimmed, they are fearsome weapons.",
        },
        [T.HORN_OF_PLENTY]: {
            name: "Horn of plenty",
            description: "Your temple produces 8 material and 8 ether each cycle.",
            story: "The horn of plenty grants any oracle victory, but the paperwork and delivery times put most of them off.",
        },
        [T.LEVITATION]: {
            name: "Levitation",
            description: "Lets you create the Skywalker at the Dojo.",
            story: "Dangrens pray so much that their heads grow heavy with wisdom. By thinking of nothing at all, most get back to a decent weight, or less.",
        },
        [T.DRAGONFLY_TROWEL]: {
            name: "Dragonfly trowels",
            description: "Buildings take 30% less time to build.",
            story: "Dragonfly trowels are minor ethereal creatures, of great help in building, where golems are of little use.",
        },
        [T.STERILIZING_BATH]: {
            name: "Purifying shower",
            description: "Each cycle, each Fountain removes a bad status from a unit flying over the island.",
            story: "Nothing like an ethereal shower after battle to get rid of the parasites and of your enemies' blood.",
        },
        [T.DRYAD]: {
            name: "Dryads",
            description: "Your Forests bring 1 more ether each cycle.",
            story: "Dryads are tiny beings living in the forest. Spend enough time with each tree and they share the sylvan energy they guard.",
        },
        [T.ETHERUPTION]: {
            name: "Etheruption",
            description: "Your sacred Sources bring 4 more ether each cycle.",
            story: "Wells breathe ether in cycles; after steady and sincere prayers around a sacred source, an eruption like no other can follow.",
        },
        [T.GOLEMISSARY]: {
            name: "Golemissary",
            description: "A Hoplite or Goliath attacking alone does double damage.",
            story: "Golems are shy and lack confidence. A month with the priests of Akmorpan turns them into true golem heroes.",
        },
        [T.LASER_FIREFLY]: {
            name: "Laser fireflies",
            description: "Sculpted units take 50% less time to create.",
            story: "These minor ethereal creatures make a tiny laser that lets sculptors carve the finest parts of Dangren automatons.",
        },
        [T.ETHERAL_GATE]: {
            name: "Ethereal gate",
            description: "All your buildings gain 1 armour.",
            story: "Not as good as a battle towel, but still awfully confusing for enemy missiles.",
        },
        [T.FLEXIBLE_CUIRASS]: {
            name: "Supple cuirass",
            description: "Your Venefikts, Hydrons and Polpides gain 2 armour.",
            story: "The naturally tough skin of the stupid Mouchtons makes a warm and very trendy extra cuirass.",
        },
        [T.ARCADIE_FLAME]: {
            name: "Flame of Arcadia",
            description: "All your units gain 1 attack.",
            story: "The spiritual flame burns bodies and minds alike, and makes every Dangren a better warrior.",
        },
    } satisfies Record<Technology, TechnologyText>,
};
