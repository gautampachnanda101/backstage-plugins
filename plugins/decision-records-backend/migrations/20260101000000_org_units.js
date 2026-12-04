/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  // Repo-mapping rules. The unit a rule points at lives in the org-units plugin, so this is not a foreign key.
  await knex.schema.createTable('org_unit_rules', table => {
    table.string('id').primary();
    table.string('unit_id').notNullable();
    table.string('kind').notNullable();
    table.string('value').notNullable();
    table.integer('priority').notNullable().defaultTo(100);
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.index('unit_id');
    table.index(['kind', 'value']);
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('org_unit_rules');
};
