const { DataTypes } = require('sequelize');
const { STRING } = DataTypes;

const hasColumn = async (query, tableName, columnName) => {
  const table = await query.describeTable(tableName);
  return Object.prototype.hasOwnProperty.call(table, columnName);
};

const up = async (query) => {
  if (!(await hasColumn(query, 'apps', 'aliases'))) {
    await query.addColumn('apps', 'aliases', {
      type: STRING,
      allowNull: false,
      defaultValue: '',
    });
  }

  if (!(await hasColumn(query, 'bookmarks', 'aliases'))) {
    await query.addColumn('bookmarks', 'aliases', {
      type: STRING,
      allowNull: false,
      defaultValue: '',
    });
  }
};

const down = async (query) => {
  if (await hasColumn(query, 'apps', 'aliases')) {
    await query.removeColumn('apps', 'aliases');
  }

  if (await hasColumn(query, 'bookmarks', 'aliases')) {
    await query.removeColumn('bookmarks', 'aliases');
  }
};

module.exports = {
  up,
  down,
};
