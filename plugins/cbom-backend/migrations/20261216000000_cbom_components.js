/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('cbom_components', table => {
    table.string('entity_ref').primary();
    table.string('state').notNullable();
    table.text('url').nullable();
    table.string('etag').nullable();
    table.string('rules_hash').notNullable();
    table.string('spec_version').nullable();
    table.boolean('truncated').notNullable().defaultTo(false);
    table.text('counts').notNullable();
    table.text('assets', 'longtext').notNullable();
    table.text('message').nullable();
    table.string('collected_at').notNullable();
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('cbom_components');
};
