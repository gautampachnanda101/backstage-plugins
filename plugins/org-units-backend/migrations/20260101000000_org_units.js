/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('org_units', table => {
    table.string('id').primary();
    table.string('name').notNullable();
    // not a foreign key: the parent may be a unit declared in app-config, which has no row here
    table.string('parent_id').nullable();
    table.string('type').notNullable();
    table.text('settings').nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.string('created_by').nullable();
    table.index('parent_id');
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('org_units');
};
