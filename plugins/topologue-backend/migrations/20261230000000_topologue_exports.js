/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('topologue_exports', table => {
    table.string('entity_ref').primary();
    table.string('state').notNullable();
    // where the manifest was found, and its etag when the host gives one
    table.text('url').nullable();
    table.string('etag').nullable();
    // the manifest as the common package read and bounded it, never the raw file
    table.text('manifest', 'longtext').nullable();
    table.text('message').nullable();
    table.string('collected_at').notNullable();
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('topologue_exports');
};
