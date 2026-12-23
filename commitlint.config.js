// Commit message rules: Conventional Commits, see docs/CONVENTIONS.md (Git)
export default {
    extends: ["@commitlint/config-conventional"],
    rules: {
        "header-max-length": [2, "always", 72],
    },
};
