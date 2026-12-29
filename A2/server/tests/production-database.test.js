const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

let memoryServerCreated = false;
const mongooseMock = {
  connect: async () => {
    throw new Error('test database unavailable');
  }
};
const memoryServerMock = {
  MongoMemoryServer: {
    create: async () => {
      memoryServerCreated = true;
      return { getUri: () => 'mongodb://memory' };
    }
  }
};

const databaseConfigPath = path.resolve(__dirname, '../config/db.js');
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (parent.filename === databaseConfigPath && request === 'mongoose') return mongooseMock;
  if (parent.filename === databaseConfigPath && request === 'mongodb-memory-server') return memoryServerMock;
  return originalLoad.call(this, request, parent, isMain);
};

const connectDB = require('../config/db');
Module._load = originalLoad;

test('does not silently use an in-memory database in production', async () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  memoryServerCreated = false;

  try {
    await assert.rejects(connectDB(), /MongoDB connection failed in production/);
    assert.equal(memoryServerCreated, false);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});
