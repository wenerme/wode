OUTPUT_DIR ?= $(CURDIR)
GRAMMAR := $(CURDIR)/grammar
COMMON := "$(GRAMMAR)/query.peggy" "$(GRAMMAR)/expressions.peggy" "$(GRAMMAR)/tokens.peggy"
PEGC := pnpm dlx --yes peggy@5.1.1 --format es --cache --allowed-start-rules Main

.PHONY: gen gen-full gen-query
gen: gen-full gen-query

gen-full:
	mkdir -p "$(OUTPUT_DIR)"
	$(PEGC) "$(GRAMMAR)/statements.peggy" $(COMMON) "$(GRAMMAR)/ddl.peggy" "$(GRAMMAR)/write.peggy" --output "$(OUTPUT_DIR)/parser.js"

gen-query:
	mkdir -p "$(OUTPUT_DIR)/query"
	$(PEGC) "$(GRAMMAR)/query-entry.peggy" $(COMMON) --output "$(OUTPUT_DIR)/query/parser.js"
