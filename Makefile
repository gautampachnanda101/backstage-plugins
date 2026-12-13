# Everyday commands for this repository. Run `make` (or `make help`) to see them.
# Every target runs the same ./yarnw script you could type yourself, so nothing here is special (CNV-ENV-4).

.DEFAULT_GOAL := help
SHELL := /bin/sh
YARN := ./yarnw

# Colour only when writing to a terminal and NO_COLOR is not set (https://no-color.org). It is decided when a
# recipe runs, because make captures the output of $(shell), which would never look like a terminal.
COLORS := if [ -t 1 ] && [ -z "$$NO_COLOR" ]; then B=$$(printf '\033[1m'); D=$$(printf '\033[2m'); G=$$(printf '\033[32m'); Y=$$(printf '\033[33m'); C=$$(printf '\033[36m'); R=$$(printf '\033[0m'); else B=; D=; G=; Y=; C=; R=; fi

# step <what>: the line printed before a command runs
define step
	@$(COLORS); printf "$$C$$B▶ %s$$R\n" "$(1)"
endef

.PHONY: help
help: ## Show this list
	@$(COLORS); printf "\n$${B}Decision records for Backstage$$R  $${D}make <target>$$R\n"; \
	  awk -v y="$$Y$$B" -v g="$$G" -v r="$$R" 'BEGIN { FS = ":.*## " } \
	    /^##@ / { printf "\n%s%s%s\n", y, substr($$0, 5), r; next } \
	    /^[a-zA-Z0-9_.-]+:.*## / { printf "  %s%-18s%s %s\n", g, $$1, r, $$2 }' $(MAKEFILE_LIST); \
	  printf "\n$${D}Colour is off when output is not a terminal or NO_COLOR is set.$$R\n\n"

##@ Get started

.PHONY: install
install: ## Install the dependencies
	$(call step,yarn install)
	@$(YARN) install

.PHONY: demo-data
demo-data: ## Fetch the sample and public example repositories (once; run again to update)
	$(call step,yarn demo:prepare)
	@$(YARN) demo:prepare

.PHONY: hooks
hooks: ## Make git run the full CI checks before every push
	$(call step,point git at .githooks)
	@node scripts/install-hooks.mjs
	@$(COLORS); printf "$${G}git will now run 'make verify' before each push. Skip once with: git push --no-verify$$R\n"

##@ Run it

.PHONY: dev
dev: ## Start the demo app and backend (asks before stopping anything on its ports)
	$(call step,yarn dev)
	@$(YARN) dev

.PHONY: ports
ports: ## Show what is using the ports the demo needs (3000, 7007, 7100); stops nothing
	@$(COLORS); for p in 3000 7007 7100; do \
	  printf "$${B}port %s$$R  " $$p; \
	  lsof -nP -iTCP:$$p -sTCP:LISTEN 2>/dev/null | awk 'NR==2 { print $$1 " (process " $$2 ")"; f=1 } END { if (!f) print "free" }'; \
	done

.PHONY: docker-demo
docker-demo: ## Build and run the Docker demo (DECISIONS_PORT=7100 to change the port)
	$(call step,yarn docker:demo)
	@$(YARN) docker:demo

.PHONY: docker-down
docker-down: ## Stop the Docker demo and remove its database
	$(call step,yarn docker:down)
	@$(YARN) docker:down

.PHONY: docker-build
docker-build: ## Build the Docker image only
	$(call step,yarn docker:build)
	@$(YARN) docker:build

##@ Show it off

.PHONY: show
show: ## Run the published demo image and say where to click (DECISIONS_PORT, DEMO_TAG, NO_EXAMPLES=1)
	$(call step,yarn demo:published)
	@$(YARN) demo:published

.PHONY: show-update
show-update: ## Fetch the newest published demo image without starting it (make show also does this)
	$(call step,yarn demo:published:pull)
	@$(YARN) demo:published:pull

.PHONY: show-down
show-down: ## Stop the published demo
	$(call step,yarn demo:published:down)
	@$(YARN) demo:published:down

.PHONY: show-logs
show-logs: ## Follow the log of the published demo
	$(call step,yarn demo:published:logs)
	@$(YARN) demo:published:logs

##@ Check your work

.PHONY: verify
verify: ## Everything CI checks, in CI order. Run this before you push
	$(call step,yarn verify)
	@$(YARN) verify

.PHONY: types
types: ## Type check
	$(call step,yarn tsc)
	@$(YARN) tsc

.PHONY: lint
lint: ## Lint the code
	$(call step,yarn lint:all)
	@$(YARN) lint:all

.PHONY: lint-docs
lint-docs: ## Lint the documentation and the spec IDs
	$(call step,yarn lint:docs)
	@$(YARN) lint:docs

.PHONY: check-docs
check-docs: ## Check that the guide matches the settings and packages
	$(call step,yarn check:docs)
	@$(YARN) check:docs

.PHONY: test
test: ## Unit tests with the 100% coverage gate
	$(call step,yarn test:all)
	@$(YARN) test:all

.PHONY: test-scripts
test-scripts: ## Tests of the scripts in scripts/
	$(call step,yarn test:scripts)
	@$(YARN) test:scripts

.PHONY: e2e
e2e: ## End-to-end tests in a browser, with accessibility checks
	$(call step,yarn e2e)
	@$(YARN) e2e

.PHONY: api-reports
api-reports: ## Rebuild the API reports (commit the changed report.api.md files)
	$(call step,yarn build:api-reports)
	@$(YARN) build:api-reports

.PHONY: format
format: ## Format everything with Prettier
	$(call step,yarn prettier:fix)
	@$(YARN) prettier:fix

##@ Build and release

.PHONY: build
build: ## Build every package
	$(call step,yarn build:all)
	@$(YARN) build:all

.PHONY: check-pack
check-pack: ## Check what each package would publish
	$(call step,yarn check:pack)
	@$(YARN) check:pack

.PHONY: changeset
changeset: ## Describe a change for the release notes (needed for a published package)
	$(call step,yarn changeset)
	@$(YARN) changeset

.PHONY: version
version: ## Apply the changesets: bump versions and write changelogs (for a release PR)
	$(call step,yarn changeset version)
	@$(YARN) changeset version

.PHONY: test-released
test-released: ## Install the published packages in a fresh app in Docker and smoke test them
	$(call step,yarn test:released)
	@$(YARN) test:released

##@ Tidy up

.PHONY: clean
clean: ## Remove build output
	$(call step,yarn clean)
	@$(YARN) clean
