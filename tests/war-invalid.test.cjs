const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');
const { TextChannel } = require('discord.js');

const sent = [];
const warnings = [];
const errors = [];
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (parent?.filename.endsWith('/dist/data/notification.js')) {
    if (request === '../Bot') return {
      data: { channelFor: () => ({}) },
      getRelativeDiscordTime: (date) => `<t:${Math.round(new Date(date).getTime() / 1000)}:R>`,
      sendMessage: async (channel, payload) => sent.push(payload),
    };
    if (request === '../embeds/structureNotification') return { DOTLAN_MAP_URL: '' };
    if (request === '../starbases') return {};
    if (request === '../embeds/generalNotification') return {
      generateGeneralNotificationEmbed: (colour, title, message, timestamp, author, thumbnail) => ({ title, message, thumbnail }),
    };
    if (request === '../Logger') return {
      LOGGER: {
        warning: (message) => warnings.push(message),
        error: (message) => errors.push(message),
        debug: () => {},
      },
    };
    if (request === '@localisprimary/esi') return {
      EsiClient: class {
        async getAlliance({ alliance_id }) {
          if (alliance_id === 99012239) return { data: { name: 'Declaring Alliance' } };
          throw new Error('not an alliance');
        }
        async getCorporation({ corporation_id }) {
          if (corporation_id === 98842249) return { data: { name: 'Target Corp' } };
          throw new Error('not a corporation');
        }
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

let notifications;
try {
  notifications = require('../dist/data/notification.js');
}
finally {
  Module._load = originalLoad;
}
notifications.initNotifications();

const channel = Object.create(TextChannel.prototype);
const corp = { channelIds: ['test'], corpName: 'Our Corp' };
const client = { channels: { cache: new Map([['test', channel]]) } };
const parties = 'againstID: 98842249\ndeclaredByID: 99012239\n';
const endDate = 'endDate: 134417594400000000\n';

async function dispatch(type, text) {
  const config = notifications.messageTypes.get(type);
  assert.ok(config, `Missing handler for ${type}`);
  await config.handler({
    ...config,
    client,
    corp,
    note: { type, text, timestamp: '2026-12-13T22:04:00Z' },
  });
  assert.equal(errors.length, 0);
  return sent.pop().embeds[0];
}

test('WarInvalid reports both parties and the scheduled end', async () => {
  const embed = await dispatch('WarInvalid', parties + endDate);
  assert.equal(embed.title, 'War No Longer Valid');
  assert.match(embed.message, /declared by Declaring Alliance \(Alliance\) against Target Corp \(Corporation\) is no longer valid/);
  assert.match(embed.message, /Scheduled war end: <t:1797285840:R>/);
  assert.equal(embed.thumbnail, undefined);
});

test('WarInvalid still reports when the end date is missing or malformed', async () => {
  assert.match((await dispatch('WarInvalid', parties)).message, /Scheduled war end: not provided/);
  assert.match((await dispatch('WarInvalid', parties + 'endDate: invalid\n')).message, /Scheduled war end: unavailable/);
  assert.match((await dispatch('WarInvalid', parties + 'endDate: 999999999999999999999999999999999999\n')).message, /Scheduled war end: unavailable/);
  assert.equal(warnings.length, 2);
});

test('CONCORD retraction retains its existing message and thumbnail', async () => {
  const embed = await dispatch('WarRetractedByConcord', parties + endDate);
  assert.match(embed.message, /CONCORD has retracted the war/);
  assert.match(embed.message, /War ended: <t:1797285840:R>/);
  assert.match(embed.thumbnail, /alliances\/99012239\/logo/);
});
