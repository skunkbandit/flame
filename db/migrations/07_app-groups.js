const { DataTypes } = require('sequelize');
const { STRING } = DataTypes;

const hasColumn = async (query, tableName, columnName) => {
  const table = await query.describeTable(tableName);
  return Object.prototype.hasOwnProperty.call(table, columnName);
};

const up = async (query) => {
  if (!(await hasColumn(query, 'apps', 'group'))) {
    await query.addColumn('apps', 'group', {
      type: STRING,
      allowNull: false,
      defaultValue: '',
    });
  }
};

const down = async (query) => {
  if (await hasColumn(query, 'apps', 'group')) {
    await query.removeColumn('apps', 'group');
  }
};

module.exports = {
  up,
  down,
};
