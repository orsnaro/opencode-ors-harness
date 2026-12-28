# Contributing

- Start a short-lived branch for each change. Keep commits focused and explain
  why the behavior changed.
- Run the relevant checks in [AGENTS.md](AGENTS.md). Include the roadmap item,
  results, and anything unverified in the pull request.
- Ask the owner to review changes to a stable guarantee before implementation.
  At milestone reviews, ask which new guarantees belong in the contract.
- **Example release flow:** Merge reviewed changes into `dev`, validate them in
  `staging`, then promote to `main` with release approval. A merged pull request
  alone does not authorize a production deployment.
