/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  // A reader's saved search: the search term, result types and filters, as the search page holds them (SRCH-FE-4).
  await knex.schema.createTable('saved_searches', table => {
    table.string('id').primary();
    table.string('owner_ref').notNullable();
    table.string('name').notNullable();
    table.text('query').notNullable();
    table.boolean('shared').notNullable().defaultTo(false);
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.index('owner_ref');
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('saved_searches');
};
