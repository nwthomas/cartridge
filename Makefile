.PHONY: build clean core core-debug dev help install lint preview typecheck

CORE := src/core/wasm/mgba.js
ENSURE_CORE = @test -f $(CORE) || $(MAKE) core

build: ## Build the production app into dist/ (builds the core first if missing)
	$(ENSURE_CORE)
	bun run build

clean: ## Remove build output (native build dir, generated core, dist/)
	rm -rf build src/core/wasm dist

core: ## Compile the mGBA core + C glue to WebAssembly (release, -O3)
	./scripts/build-core.sh release

core-debug: ## Compile the mGBA core with debug info and assertions
	./scripts/build-core.sh debug

dev: ## Start the Vite dev server with COOP/COEP headers (builds the core first if missing)
	$(ENSURE_CORE)
	bun run dev

help: ## List available commands
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install JS dependencies and fetch the mGBA submodule
	git submodule update --init vendor/mgba
	bun install

lint: ## Lint the app with oxlint
	bun run lint

preview: ## Serve the production build locally with COOP/COEP headers
	bun run preview

typecheck: ## Type-check the app without emitting
	bunx tsc -b
