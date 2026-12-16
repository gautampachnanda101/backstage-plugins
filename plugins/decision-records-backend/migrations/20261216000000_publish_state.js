/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  // Where each record was published, so an unchanged one is not sent again and a changed one updates the same page.
  await knex.schema.createTable('publish_state', table => {
    table.string('entity_ref').notNullable();
    table.string('target').notNullable();
    table.string('space');
    table.string('external_id');
    table.string('external_url');
    table.string('content_hash');
    table.string('source_hash');
    table.integer('version');
    table.string('last_status').notNullable();
    table.primary(['entity_ref', 'target']);
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('publish_state');
};
