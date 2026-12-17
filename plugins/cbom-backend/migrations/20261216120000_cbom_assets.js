// @ts-check

/** One row per asset, so that the organisation's views do not open every CBOM (ADR011). */
/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('cbom_assets', t => {
    t.string('entity_ref').notNullable();
    t.string('asset_id', 255).notNullable();
    t.string('name', 255).notNullable();
    t.string('status').notNullable();
    t.string('expires');
    t.index(['entity_ref'], 'cbom_assets_ref');
    t.index(['name'], 'cbom_assets_name');
    t.index(['expires'], 'cbom_assets_expires');
  });
  await knex.schema.alterTable('cbom_components', t => {
    t.string('scanned_at');
  });
  // what was read before has no rows here yet, so read it again
  await knex('cbom_components').delete();
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('cbom_assets');
  await knex.schema.alterTable('cbom_components', t => {
    t.dropColumn('scanned_at');
  });
};
