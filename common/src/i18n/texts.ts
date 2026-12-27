/** Name, in-game description and flavour text of a construction */
export interface ConstructionText {
    name: string;
    description: string;
    /** The story under a building's description, in its details */
    flavour?: string;
}

/** Name, effect and story of a technology */
export interface TechnologyText {
    name: string;
    description: string;
    story: string;
}
