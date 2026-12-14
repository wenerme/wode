OUTPUT_DIR ?= $(CURDIR)
GRAMMAR := $(CURDIR)/grammar
COMMON := "$(GRAMMAR)/query.peggy" "$(GRAMMAR)/expressions.peggy" "$(GRAMMAR)/tokens.peggy"
DDL := "$(GRAMMAR)/ddl-table.peggy" "$(GRAMMAR)/ddl-object.peggy"
PEGC := pnpm dlx --yes peggy@5.1.1 --format es --cache --allowed-start-rules Main

.PHONY: gen
gen:
	mkdir -p "$(OUTPUT_DIR)/query"
	$(PEGC) "$(GRAMMAR)/statements.peggy" $(COMMON) $(DDL) --output "$(OUTPUT_DIR)/parser.js"
	$(PEGC) "$(GRAMMAR)/query-entry.peggy" $(COMMON) --output "$(OUTPUT_DIR)/query/parser.js"
