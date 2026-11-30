CORE := src/core/wasm/mgba.js
C_SOURCES := $(wildcard native/*.c native/*.h)
CLANG_FORMAT ?= $(if $(shell command -v xcrun),xcrun clang-format,clang-format)

.PHONY: check
check: core-if-missing fmt-check lint typecheck test build ## Run everything CI runs

.PHONY: build
build: core-if-missing ## Build the production app
	bun run build

.PHONY: clean
clean: ## Remove build output
	rm -rf build .next

.PHONY: core
core: ## Build the WebAssembly core
	./scripts/build-core.sh release

.PHONY: core-check
core-check: core ## Fail if the committed core is stale
	@if [ -n "$$(git status --porcelain -- src/core/wasm)" ]; then \
		git status --short -- src/core/wasm; \
		echo "core-check: src/core/wasm doesn't match the source. Run \`make core\` and commit it." >&2; \
		exit 1; \
	fi

.PHONY: core-debug
core-debug: ## Build the core with debug info
	./scripts/build-core.sh debug

.PHONY: core-if-missing
core-if-missing:
	@test -f $(CORE) || $(MAKE) core

.PHONY: fmt
fmt: fmt-ts fmt-c ## Format TypeScript and C

.PHONY: fmt-c
fmt-c: ## Format C
	$(CLANG_FORMAT) -i $(C_SOURCES)

.PHONY: fmt-check
fmt-check: fmt-check-ts fmt-check-c ## Check all formatting

.PHONY: fmt-check-c
fmt-check-c: ## Check C formatting
	$(CLANG_FORMAT) --dry-run -Werror $(C_SOURCES)

.PHONY: fmt-check-ts
fmt-check-ts: ## Check TypeScript formatting
	bun run fmt:check

.PHONY: fmt-ts
fmt-ts: ## Format TypeScript
	bun run fmt

.PHONY: default-library
default-library: ## Set the starter library (DIR=…)
	bun scripts/default-library.ts $(DIR)

.PHONY: dev
dev: core-if-missing ## Start the dev server
	bun run dev

.PHONY: help
help: ## List commands
	@grep -E '^[a-zA-Z0-9_ -]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

.PHONY: install i
install i: ## Install dependencies
	git submodule update --init vendor/mgba
	bun install

.PHONY: lint
lint: lint-ts lint-c ## Run all linters

.PHONY: lint-c
lint-c: ## Lint C
	./scripts/lint-c.sh

.PHONY: lint-ts
lint-ts: ## Lint TypeScript
	bun run lint

.PHONY: migrate
migrate: ## Apply database migrations
	bun scripts/migrate.ts

.PHONY: preview
preview: ## Serve the production build
	bun run start

.PHONY: s3-cors
s3-cors: ## Set bucket CORS (ORIGINS=…)
	bun scripts/s3-cors.ts $(ORIGINS)

.PHONY: test
test: ## Run unit tests
	bun run test

.PHONY: typecheck
typecheck: ## Type-check TypeScript
	bun run typecheck
