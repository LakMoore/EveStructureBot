/*
{
    is_read: true,
    notification_id: 1767889141,
    sender_id: 1000137,
    sender_type: 'corporation',
    text: 'allianceID: 99011699\n' +
      'allianceLinkData:\n' +
      '- showinfo\n' +
      '- 16159\n' +
      '- 99011699\n' +
      'allianceName: We Forsakened Few\n' +
      'armorPercentage: 100.0\n' +
      'charID: 2117375278\n' +
      'corpLinkData:\n' +
      '- showinfo\n' +
      '- 2\n' +
      '- 840323545\n' +
      'corpName: The Forsakened Few\n' +
      'hullPercentage: 100.0\n' +
      'shieldPercentage: 94.98224673480567\n' +
      'solarsystemID: 31001712\n' +
      'structureID: &id001 1039189968644\n' +
      'structureShowInfoData:\n' +
      '- showinfo\n' +
      '- 35835\n' +
      '- *id001\n' +
      'structureTypeID: 35835\n',
    timestamp: '2023-05-03T21:41:00Z',
    type: 'StructureUnderAttack'
  }*/

import type { Client } from 'discord.js';
import { Colors, TextChannel } from 'discord.js';
import type { AuthenticatedCorp, DiscordChannel } from './data';
import { DOTLAN_MAP_URL } from '../embeds/structureNotification';
import { data, getRelativeDiscordTime, sendMessage } from '../Bot';
import {
  getAllianceName,
  getCharacterName,
  getCorpName,
  getItemName,
  getMoonName,
  getPlanetName,
  getRegionNameFromSystemId,
  getSystemName,
} from '../starbases';
import type {
  GetCharacterNotificationsResponse
} from '@localisprimary/esi';
import {
  EsiClient
} from '@localisprimary/esi';
import { generateGeneralNotificationEmbed } from '../embeds/generalNotification';
import { LOGGER } from '../Logger';

interface NotificationDetails {
  client: Client<boolean>;
  corp: AuthenticatedCorp;
  note: GetCharacterNotificationsResponse[number];
  message: string;
  colour: number;
  role_to_mention: (c: DiscordChannel) => string | undefined;
  structureStateMessage: boolean;
  structureFuelMessage: boolean;
  miningUpdatesMessage: boolean;
}

// Static list of notifications the bot should ignore (no action required)
const NOOP_NOTIFICATIONS: Array<
  GetCharacterNotificationsResponse[number]['type']
> =
  [
    'BillPaidCorpAllMsg',
    'CharAppAcceptMsg',
    'CharAppRejectMsg',
    'CharAppWithdrawMsg',
    'CharLeftCorpMsg',
    'CloneActivationMsg2',
    'CloneRevokedMsg2',
    'ContactAdd',
    'CorpAllBillMsg',
    'CorpAppNewMsg',
    'CorporationGoalClosed',
    'CorporationGoalCreated',
    'DailyItemRewardAutoClaimed',
    'ExpertSystemExpired',
    'FacWarLPPayoutEvent',
    'FreelanceProjectCompleted',
    'FreelanceProjectExpired',
    'GameTimeAdded',
    'GiftReceived',
    'InsuranceExpirationMsg',
    'InsuranceIssuedMsg',
    'InsurancePayoutMsg',
    'JumpCloneDeletedMsg1',
    'JumpCloneDeletedMsg2',
    'KillReportFinalBlow',
    'KillReportVictim',
    'KillRightEarned',
    'LocateCharMsg',
    'NPCStandingsLost',
    'RaffleExpired',
    'RaffleFinished',
    'SeasonalChallengeCompleted',
    'StructureItemsDelivered',
    'StructureItemsMovedToSafety',
  ];

export function parseNotificationText(text?: string) {
  if (text) {
    const lines = text.split('\n');
    const result: { [key: string]: string } = {};
    for (const line of lines) {
      const separatorIndex = line.indexOf(':');
      if (separatorIndex >= 0) {
        const key = line.slice(0, separatorIndex); // don't trim the key, some notifications have important leading spaces to differentiate similar keys (e.g. "typeID" vs "  typeID")
        const value = line
          .slice(separatorIndex + 1)
          .replace('&id001', '')
          .trim();
        result[key] = value;
      }
    }
    return result;
  }
  return {};
}

export const messageTypes = new Map<
  GetCharacterNotificationsResponse[number]['type'],
  {
    message: string;
    colour: number;
    role_to_mention: (c: DiscordChannel) => string | undefined;
    handler: (details: NotificationDetails) => Promise<void>;
    structureStateMessage: boolean;
    structureFuelMessage: boolean;
    miningUpdatesMessage: boolean;
  }
>();

export function initNotifications() {
  messageTypes.set(
    'SkyhookUnderAttack',
    {
      message: 'SKYHOOK UNDER ATTACK',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSkyhookNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SkyhookLostShields',
    {
      message: 'SKYHOOK LOST SHIELDS',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSkyhookNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SkyhookDeployed',
    {
      message: 'SKYHOOK DEPLOYED',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleSkyhookNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SkyhookDestroyed',
    {
      message: 'SKYHOOK DESTROYED',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSkyhookNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SkyhookOnline',
    {
      message: 'SKYHOOK ONLINE',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleSkyhookNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureUnderAttack',
    {
      message: 'STRUCTURE UNDER ATTACK',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'MoonminingExtractionStarted',
    {
      message: 'Moon mining extraction started',
      colour: Colors.Blue,
      role_to_mention: () => undefined,
      handler: handleMoonMiningNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: true,
    }
  );

  messageTypes.set(
    'MoonminingExtractionCancelled',
    {
      message: 'Moon mining extraction cancelled',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleMoonMiningNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: true,
    }
  );

  messageTypes.set(
    'MoonminingExtractionFinished',
    {
      message: 'Moon mining extraction finished',
      colour: Colors.Blue,
      role_to_mention: () => undefined,
      handler: handleMoonMiningNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: true,
    }
  );

  messageTypes.set(
    'MoonminingAutomaticFracture',
    {
      message: 'Moon mining automatic fracture triggered',
      colour: Colors.Blue,
      role_to_mention: () => undefined,
      handler: handleMoonMiningNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: true,
    }
  );

  messageTypes.set(
    'MoonminingLaserFired',
    {
      message: 'Moon mining laser fired',
      colour: Colors.Blue,
      role_to_mention: () => undefined,
      handler: handleMoonMiningNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: true,
    }
  );

  messageTypes.set(
    'StructureFuelAlert',
    {
      message: 'Structure low on fuel',
      colour: Colors.Yellow,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureNotification,
      structureStateMessage: false,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureNoReagentsAlert',
    {
      message: 'Structure has run out of reagents',
      colour: Colors.Yellow,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureNotification,
      structureStateMessage: false,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureLowReagentsAlert',
    {
      message: 'Structure running low on reagents',
      colour: Colors.Yellow,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureNotification,
      structureStateMessage: false,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureImpendingAbandonmentAssetsAtRisk',
    {
      message: 'Structure Impending Abandonment (Assets At Risk)',
      colour: Colors.Orange,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureImpendingAbandonmentNotification,
      structureStateMessage: true,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureDestroyed',
    {
      message: 'Structure destroyed',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureLostArmor',
    {
      message: 'Structure armor depleated',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureLostShields',
    {
      message: 'Structure shields depleated',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureOnline',
    {
      message: 'Structure online',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureServicesOffline',
    {
      message: 'Structure services offline',
      colour: Colors.Red,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureUnanchoring',
    {
      message: 'Structure has started unanchoring',
      colour: Colors.Red,
      role_to_mention: () => undefined,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureWentHighPower',
    {
      message: 'Structure power restored',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureWentLowPower',
    {
      message: 'Structure power failed',
      colour: Colors.Red,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: true,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'OrbitalAttacked',
    {
      message: 'POCO Attacked',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'OrbitalReinforced',
    {
      message: 'POCO Re-inforced',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'TowerAlertMsg',
    {
      message: 'POS Under Attack',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleTowerNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'TowerResourceAlertMsg',
    {
      message: 'POS Needs Resources',
      colour: Colors.Red,
      role_to_mention: (c) => c.low_fuel_role,
      handler: handleTowerNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructureAnchoring',
    {
      message: 'Structure Anchoring',
      colour: Colors.Yellow,
      role_to_mention: () => undefined,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'StructuresReinforcementChanged',
    {
      message: 'Structure Reinforcement Time Changed',
      colour: Colors.Yellow,
      role_to_mention: () => undefined,
      handler: handleStructuresReinforcementChangedNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'OwnershipTransferred',
    {
      message: 'Structure Ownership Transferred',
      colour: Colors.Yellow,
      role_to_mention: () => undefined,
      handler: handleOwnershipTransferredNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarDeclared',
    {
      message: 'War Declared',
      colour: Colors.Red,
      role_to_mention: () => undefined,
      handler: handleWarDeclaredNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarInherited',
    {
      message: 'War Inherited',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarInheritedNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarAllyInherited',
    {
      message: 'War Ally Inherited',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarInheritedNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarSurrenderOfferMsg',
    {
      message: 'War Surrender Offer',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarSurrenderOfferNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'AcceptedSurrender',
    {
      message: 'War Surrender Accepted',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleAcceptedSurrenderNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CorpWarSurrenderMsg',
    {
      message: 'Corporation War Surrender',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleCorpWarSurrenderNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'MutualWarInviteSent',
    {
      message: 'Mutual War Invitation Sent',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleMutualWarInviteSentNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'AllWarCorpJoinedAllianceMsg',
    {
      message: 'Corporation Joined Alliance (War Risk)',
      colour: Colors.Orange,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleAllWarCorpJoinedAllianceNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarHQRemovedFromSpace',
    {
      message: 'War Headquarters No Longer Exists',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarHQRemovedFromSpaceNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarRetractedByConcord',
    {
      message: 'War Retracted by CONCORD',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarEndNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'WarInvalid',
    {
      message: 'War No Longer Valid',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleWarEndNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CorpNoLongerWarEligible',
    {
      message: 'Corporation No Longer War Eligible',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleCorpNoLongerWarEligibleNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CorpBecameWarEligible',
    {
      message: 'Corporation Became War Eligible',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleCorpBecameWarEligibleNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SovStructureReinforced',
    {
      message: 'Sovereignty Hub Reinforced',
      colour: Colors.Orange,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSovStructureReinforcedNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SovStructureDestroyed',
    {
      message: 'Sovereignty Hub Destroyed',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SovCommandNodeEventStarted',
    {
      message: 'Sovereignty Command Node Event Started',
      colour: Colors.Orange,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSovCommandNodeEventStartedNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SovAllClaimAquiredMsg',
    {
      message: 'Sovereignty Claim Acquired',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleSovAllClaimAquiredNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'SovAllClaimLostMsg',
    {
      message: 'Sovereignty Claim Lost',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleSovAllClaimLostNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'EntosisCaptureStarted',
    {
      message: 'Entosis Capture Started',
      colour: Colors.Red,
      role_to_mention: (c) => c.attack_alert_role,
      handler: handleStructureNotification,
      structureStateMessage: true,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CorpNewCEOMsg',
    {
      message: 'CORPORATION CEO CHANGED',
      colour: Colors.Yellow,
      role_to_mention: () => undefined,
      handler: handleCorpNewCEONotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CorpFriendlyFireDisableTimerCompleted',
    {
      message: 'CORPORATION FRIENDLY FIRE DISABLED',
      colour: Colors.Green,
      role_to_mention: () => undefined,
      handler: handleCorpFriendlyFireDisableTimerCompletedNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'BillOutOfMoneyMsg',
    {
      message: 'CORPORATION BILL PAYMENT FAILED',
      colour: Colors.Red,
      role_to_mention: () => undefined,
      handler: handleBillOutOfMoneyNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );

  messageTypes.set(
    'CharTerminationMsg',
    {
      message: 'CHARACTER TERMINATED FROM CORPORATION',
      colour: Colors.Orange,
      role_to_mention: () => undefined,
      handler: handleCharTerminationNotification,
      structureStateMessage: false,
      structureFuelMessage: false,
      miningUpdatesMessage: false,
    }
  );
}

async function noopHandler() {
  // intentionally do nothing for ignored notification types
  return;
}

async function handleBillOutOfMoneyNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const billTypeId = values['billTypeID'] || 'unknown';
    let dueDateText = 'an unknown time';

    if (values['dueDate']) {
      try {
        const dueDate = new Date(filetimeToJsTimestamp(values['dueDate']));
        if (!Number.isNaN(dueDate.getTime())) {
          dueDateText = getRelativeDiscordTime(dueDate);
        }
      }
      catch {
        // Keep the notification useful if its due date is malformed.
      }
    }

    const messageDetail = `The corporation did not have enough ISK to pay bill type ${billTypeId}. Payment was due ${dueDateText}.`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        await sendMessage(
          channel,
          {
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                messageDetail,
                details.note.timestamp,
                details.corp.corpName
              ),
            ],
          },
          `Corporation Notification: ${details.message}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleBillOutOfMoneyNotification. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCorpNewCEONotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const corpId = Number(values['corpID']) || details.corp.corpId;
    const newCeoId = Number(values['newCeoID']) || 0;
    const oldCeoId = Number(values['oldCeoID']) || 0;
    const corpName =
      corpId === details.corp.corpId
        ? details.corp.corpName
        : await getCorpName(corpId);
    const newCeoName = await getCharacterName(newCeoId);
    const oldCeoName = await getCharacterName(oldCeoId);
    const messageDetail = `The CEO changed from ${oldCeoName} (${oldCeoId}) to ${newCeoName} (${newCeoId}).`;
    const thumbnail = `https://images.evetech.net/corporations/${corpId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        await sendMessage(
          channel,
          {
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                messageDetail,
                details.note.timestamp,
                corpName,
                thumbnail
              ),
            ],
          },
          `Corporation Notification: ${details.message}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleCorpNewCEONotification. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCorpFriendlyFireDisableTimerCompletedNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const corpId = Number(values['corpID']) || details.corp.corpId;
    let corpName = details.corp.corpName;
    if (corpId !== details.corp.corpId) {
      corpName = `Corporation ${corpId}`;
      try {
        corpName = await getCorpName(corpId);
      }
      catch (error) {
        LOGGER.warning(
          `Could not resolve corporation ${corpId} for friendly-fire notification: ${error instanceof Error ? error.message : JSON.stringify(error)}`
        );
      }
    }

    const messageDetail = `Friendly fire is now disabled for ${corpName}. Aggression against corporation members will follow normal Crimewatch rules.`;
    const thumbnail = `https://images.evetech.net/corporations/${corpId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        await sendMessage(
          channel,
          {
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                messageDetail,
                details.note.timestamp,
                corpName,
                thumbnail
              ),
            ],
          },
          `Corporation Notification: ${details.message}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleCorpFriendlyFireDisableTimerCompletedNotification. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCharTerminationNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const characterId = Number(values['charID']) || 0;
    const corpId = Number(values['corpID']) || details.corp.corpId;
    let characterName = characterId
      ? `Character ${characterId}`
      : 'Unknown Character';
    if (characterId) {
      try {
        characterName = await getCharacterName(characterId);
      }
      catch (error) {
        LOGGER.warning(
          `Could not resolve terminated character ${characterId}: ${error instanceof Error ? error.message : JSON.stringify(error)}`
        );
      }
    }

    let corpName = details.corp.corpName;
    if (corpId !== details.corp.corpId) {
      corpName = `Corporation ${corpId}`;
      try {
        corpName = await getCorpName(corpId);
      }
      catch (error) {
        LOGGER.warning(
          `Could not resolve corporation ${corpId} for character termination: ${error instanceof Error ? error.message : JSON.stringify(error)}`
        );
      }
    }
    const security = values['security'];
    const messageDetail = `${characterName} was terminated from ${corpName}.${security ? ` Security status: ${security}.` : ''
      }`;
    const thumbnail = `https://images.evetech.net/corporations/${corpId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        await sendMessage(
          channel,
          {
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                messageDetail,
                details.note.timestamp,
                corpName,
                thumbnail
              ),
            ],
          },
          `Corporation Notification: ${details.message}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleCharTerminationNotification. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

export function initNoOpNotifications() {
  for (const nt of NOOP_NOTIFICATIONS) {
    if (!messageTypes.has(nt)) {
      messageTypes.set(
        nt,
        {
          message: `IGNORED: ${nt}`,
          colour: Colors.Yellow,
          role_to_mention: () => undefined,
          handler: noopHandler,
          structureStateMessage: false,
          structureFuelMessage: false,
          miningUpdatesMessage: false,
        }
      );
    }
  }
}

//https://evemaps.dotlan.net/alliance/PUT_THE_FRIES_IN_THE_BAG
const dotLanAllianceURL = 'https://evemaps.dotlan.net/alliance/';
//https://evemaps.dotlan.net/corp/Another_Drone_Regions_Crab_Corp
const dotLanCorpURL = 'https://evemaps.dotlan.net/corp/';
const warEntityLookupEsi = new EsiClient({
  userAgent: 'EveStructureBot',
});

async function handleSkyhookNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    // don't use itemID, it cannot be resolved via ESI
    const planetID = Number(values['planetID']) || 0;
    const planetName = await getPlanetName(planetID);
    const solarsystemID = Number(values['solarsystemID']) || 0;
    const systemName = await getSystemName(solarsystemID);
    const typeID = Number(values['typeID']) || 0;
    const typeName = await getItemName(typeID);

    let dotLanLink = `Unknown System`;
    if (solarsystemID) {
      dotLanLink = `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(
        ' ',
        '_'
      )})`;
    }

    const regionName = await getRegionNameFromSystemId(solarsystemID);

    let messageBody = `\n\nWhat: ${typeName}\nWhere: Planet ${planetName
      .replace(systemName, '')
      .trim()} in ${dotLanLink} (${regionName})`;

    if (values['timestamp'] && values['vulnerableTime']) {
      const jsTimestamp = filetimeToJsTimestamp(values['timestamp']); // 1764937640000 (ms since 1970)
      messageBody
        += '\n\nThe structure will exit reinforcement '
        + getRelativeDiscordTime(new Date(jsTimestamp));
    }

    messageBody += await generateStructureAggressorStatement(values);
    messageBody += generateDefenceLevelsStatement(values, 1); // Skyhooks give shield/armor/hull values as 0-100

    const thumbnail = `https://images.evetech.net/types/${typeID}/render?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        if (
          (details.structureStateMessage && thisChannel.structureStatus)
          || (details.structureFuelMessage && thisChannel.structureFuel)
        ) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageBody,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleStructureNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const structId = Number(values['structureID']) || 0;
    const thisStruct = details.corp.structures.find(
      (struct) => String(struct.structure_id) === String(structId)
    );

    const typeId =
      thisStruct?.type_id || values['structureTypeID'] || values['typeID'];
    const systemId =
      thisStruct?.system_id
      || values['solarsystemID']
      || values['solarSystemID'];
    let structureName = thisStruct?.name;
    let systemName: string | undefined;

    let dotLanLink = `Unknown System`;
    if (systemId) {
      systemName = await getSystemName(systemId);
      dotLanLink = `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(
        ' ',
        '_'
      )})`;
      structureName =
        structureName?.replace(systemName + ' - ', '').trim() || structureName;
    }

    if (structureName) {
      structureName = ` called '${structureName}'`;
    }
    else {
      structureName = '';
    }

    if (!typeId || !systemId) {
      LOGGER.error(
        `Missing typeId or systemId for structure notification. Values: ${JSON.stringify(
          values
        )}`
      );
    }

    let location = dotLanLink;
    if (values['planetID']) {
      const planetName = (await getPlanetName(Number(values['planetID'])))
        .replace(systemName ?? '', '')
        .trim();
      location = `Planet ${planetName} in ${dotLanLink}`;
    }

    let messageDetail = `What: ${await getItemName(typeId)}${structureName}
Where: ${location} (${await getRegionNameFromSystemId(systemId)})`;

    if (details.note.type === 'StructureNoReagentsAlert') {
      messageDetail +=
        '\nReagents depleted: Specific types are not provided by EVE.';
    }
    else if (details.note.type === 'StructureLowReagentsAlert') {
      messageDetail
        += '\nReagents are running low; EVE does not provide specific types or remaining quantities.';
    }

    if (values['timestamp'] && values['vulnerableTime']) {
      const jsTimestamp = filetimeToJsTimestamp(values['timestamp']); // 1764937640000 (ms since 1970)
      messageDetail
        += '\n\nThe structure will exit reinforcement '
        + getRelativeDiscordTime(new Date(jsTimestamp));
    }
    else if (values['timeLeft']) {
      const currentTime = isoToFiletime(details.note.timestamp);
      const endTime = currentTime + BigInt(values['timeLeft']);
      messageDetail
        += `\n\nAction will be complete ${getRelativeDiscordTime(
          new Date(filetimeToJsTimestamp(endTime))
        )}`;
    }

    messageDetail += await generateStructureAggressorStatement(values);
    messageDetail += generateDefenceLevelsStatement(values, 1); // Structure notifications give shield/armor/hull values as 0-1

    const thumbnail = `https://images.evetech.net/types/${typeId}/render?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        if (
          (details.structureStateMessage && thisChannel.structureStatus)
          || (details.structureFuelMessage && thisChannel.structureFuel)
          || (details.miningUpdatesMessage && thisChannel.miningUpdates)
        ) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + (error instanceof Error ? error.message : JSON.stringify(error))
    );
  }
}

async function handleOwnershipTransferredNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const newOwnerCorpId = Number(values['newOwnerCorpID']) || 0;
    const oldOwnerCorpId = Number(values['oldOwnerCorpID']) || 0;
    const structureTypeId = Number(values['structureTypeID']) || 0;
    const solarsystemID = Number(values['solarSystemID']) || 0;
    const structureName = values['structureName'] || 'Unknown structure';
    const systemName = await getSystemName(solarsystemID);
    const regionName = await getRegionNameFromSystemId(solarsystemID);
    const dotLanLink = solarsystemID
      ? `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(' ', '_')})`
      : 'Unknown System';
    const newOwnerName = newOwnerCorpId
      ? await getCorpName(newOwnerCorpId)
      : 'Unknown corporation';
    const oldOwnerName = oldOwnerCorpId
      ? await getCorpName(oldOwnerCorpId)
      : 'Unknown corporation';
    const structureTypeName = await getItemName(structureTypeId);
    const messageDetail = `${structureName} (${structureTypeName}) transferred from ${oldOwnerName} to ${newOwnerName}.
Where: ${dotLanLink} (${regionName})`;
    const thumbnail = structureTypeId
      ? `https://images.evetech.net/types/${structureTypeId}/render?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (details.structureStateMessage && thisChannel.structureStatus) {
          await sendMessage(
            channel,
            {
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleOwnershipTransferredNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

function parseStructureReinforcementInfo(text?: string) {
  const structures: Array<{ structureId: string; name: string }> = [];
  const lines = text?.split(/\r?\n/) ?? [];

  for (let index = 0; index < lines.length; index++) {
    const structureId = /^-\s+-\s+(\d+)$/.exec(lines[index].trim())?.[1];
    const nameLine = lines[index + 1]?.trim();
    const name = nameLine?.startsWith('- ')
      ? nameLine.slice(2).trim()
      : undefined;

    if (structureId && name) {
      structures.push({ structureId, name });
    }
  }

  return structures;
}

async function handleStructuresReinforcementChangedNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const structures = parseStructureReinforcementInfo(details.note.text);
    const hour = Number(values['hour']);
    const reinforcementTime =
      Number.isInteger(hour) && hour >= 0 && hour <= 23
        ? `${String(hour).padStart(2, '0')}:00 EVE time`
        : 'an unknown time';
    const structureNames = structures.map(({ structureId, name }) => {
      const thisStruct = details.corp.structures.find(
        (struct) => String(struct.structure_id) === structureId
      );
      return thisStruct?.name ?? name;
    });
    const structureCount =
      Number(values['numStructures']) || structureNames.length;
    const names =
      structureNames.length > 0
        ? `\n\nAffected structures:\n${structureNames
          .map((name) => `- ${name}`)
          .join('\n')}`
        : '';
    const messageDetail = `The reinforcement hour for ${structureCount} structure${structureCount === 1 ? '' : 's'
      } has changed to ${reinforcementTime}.${names}`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (!(channel instanceof TextChannel)) {
        continue;
      }

      const thisChannel = data.channelFor(channel);
      if (!details.structureStateMessage || !thisChannel.structureStatus) {
        continue;
      }

      let content;
      const role = details.role_to_mention(thisChannel);
      if (role) {
        content = `<@&${role}>`;
      }

      await sendMessage(
        channel,
        {
          content,
          embeds: [
            generateGeneralNotificationEmbed(
              details.colour,
              details.message,
              messageDetail,
              details.note.timestamp,
              details.corp.corpName
            ),
          ],
        },
        `Structure Notification: ${details.message}`
      );
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleStructuresReinforcementChangedNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleStructureImpendingAbandonmentNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const structureId = Number(values['structureID']) || 0;
    const thisStruct = details.corp.structures.find(
      (struct) => String(struct.structure_id) === String(structureId)
    );

    const typeId =
      thisStruct?.type_id || values['structureTypeID'] || values['typeID'];
    const systemId =
      thisStruct?.system_id
      || values['solarsystemID']
      || values['solarSystemID'];
    const daysUntilAbandon = Number(values['daysUntilAbandon']) || 0;
    const isCorpOwned = values['isCorpOwned'] === 'true';
    let structureName =
      thisStruct?.name || stripHtmlTags(values['structureLink']);

    let dotLanLink = `Unknown System`;
    if (systemId) {
      const systemName = await getSystemName(systemId);
      dotLanLink = `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(
        ' ',
        '_'
      )})`;
      structureName =
        structureName?.replace(systemName + ' - ', '').trim() || structureName;
    }

    if (!typeId || !systemId) {
      LOGGER.error(
        `Missing typeId or systemId for structure abandonment notification. Values: ${JSON.stringify(
          values
        )}`
      );
    }

    const ownership = isCorpOwned ? 'corporation-owned' : 'alliance-owned';
    const daysText =
      daysUntilAbandon > 0
        ? `in ${daysUntilAbandon} day${daysUntilAbandon === 1 ? '' : 's'}`
        : 'soon';
    const messageDetail = `A ${ownership} structure is approaching abandonment ${daysText}, and assets are at risk.
What: ${await getItemName(typeId)}${structureName ? ` called '${structureName}'` : ''
      }
Where: ${dotLanLink} (${await getRegionNameFromSystemId(systemId)})`;

    const thumbnail = `https://images.evetech.net/types/${typeId}/render?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (
          (details.structureStateMessage && thisChannel.structureStatus)
          || (details.structureFuelMessage && thisChannel.structureFuel)
          || (details.miningUpdatesMessage && thisChannel.miningUpdates)
        ) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleMoonMiningNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);

    // Ores by volume is sent in the notification text as a string like "\n  16264: 5000\n  16265: 10000\n"
    // filter values by those with keys that start with two spaces followed by only digits
    const oresByVolume = await Promise.all(
      Object
        .entries(values)
        .filter(([key]) => {
          return /^\d+$/.test(key);
        })
        .map(async ([key, value]) => {
          const typeName = await getItemName(key.trim());
          const volume = Number.parseFloat(value.trim());
          return { typeName, volume };
        })
    );

    const structId = Number(values['structureID']) || 0;
    const thisStruct = details.corp.structures.find(
      (struct) => String(struct.structure_id) === String(structId)
    );

    const typeId =
      thisStruct?.type_id || values['structureTypeID'] || values['typeID'];
    const systemId =
      thisStruct?.system_id
      || values['solarsystemID']
      || values['solarSystemID'];
    const regionName = await getRegionNameFromSystemId(systemId);
    let structureName = thisStruct?.name;

    let moonName = await getMoonName(values['moonID']);
    const isCancelled = details.note.type === 'MoonminingExtractionCancelled';
    const cancelledById = Number(values['cancelledBy']) || 0;
    const cancelledBy =
      isCancelled && cancelledById
        ? await getCharacterName(cancelledById)
        : undefined;

    let dotLanLink = `Unknown System`;
    if (systemId) {
      const systemName = await getSystemName(systemId);
      dotLanLink = `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(
        ' ',
        '_'
      )})`;
      structureName =
        structureName?.replace(systemName + ' - ', '').trim() || structureName;
      moonName = moonName.replace(systemName, '').trim();
    }

    if (structureName) {
      structureName = ` called '${structureName}'`;
    }
    else {
      structureName = '';
    }

    if (!typeId || !systemId) {
      LOGGER.error(
        `Missing typeId or systemId for structure notification. Values: ${JSON.stringify(
          values
        )}`
      );
    }

    let messageDetail = `${isCancelled
      ? `Extraction cancelled${cancelledBy ? ` by ${cancelledBy}` : ''}.\n`
      : ''
      }What: The moon drill on the ${await getItemName(typeId)}${structureName}
Where: Planet ${moonName} in ${dotLanLink} (${regionName})`;

    if (values['autoTime']) {
      const autoTime = filetimeToJsTimestamp(values['autoTime']);
      messageDetail
        += `\nThe chunk will automatically fracture ${getRelativeDiscordTime(
          new Date(autoTime)
        )}`;
    }

    if (oresByVolume.length > 0) {
      messageDetail
        += `\n\nEstimated chunk composition:\n${oresByVolume
          .map((ore) => `- ${ore.typeName}: ${formatOreVolume(ore.volume)}`)
          .join('\n')}`;
    }

    const thumbnail = `https://images.evetech.net/types/${typeId}/render?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        if (
          (details.structureStateMessage && thisChannel.structureStatus)
          || (details.structureFuelMessage && thisChannel.structureFuel)
          || (details.miningUpdatesMessage && thisChannel.miningUpdates)
        ) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleWarDeclaredNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);

    const declared_by_id = Number(values['declaredByID']) || 0;
    const declared_by_name = await getWarEntityName(declared_by_id);

    const against_id = Number(values['againstID']) || 0;
    const against_name = await getWarEntityName(against_id);

    const war_HQ = values['warHQ'] || 'Unknown Location';

    const war_message = `${declared_by_name} has declared war on ${against_name} with '${stripHtmlTags(
      war_HQ
    )}' as the designated war headquarters.`;
    const thumbnail = `https://images.evetech.net/alliances/${declared_by_id}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                war_message,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${war_message}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleWarInheritedNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const declaredById = Number(values['declaredByID']) || 0;
    // WarInherited payloads can include either opponentID or againstID for the opposing party.
    const opponentId =
      Number(values['opponentID']) || Number(values['againstID']) || 0;
    const quitterId = Number(values['quitterID']) || 0;
    const allianceId = Number(values['allianceID']) || 0;

    const declaredBy = await getWarEntityName(declaredById, 'alliance');
    const opponent = await getWarEntityName(opponentId, 'alliance');
    const quitter = await getWarEntityName(quitterId, 'corporation');
    const alliance = await getWarEntityName(allianceId, 'alliance');

    let warMessage = `${quitter} has inherited an active war between ${declaredBy} and ${opponent}.`;
    // allianceID can refer to the alliance context of the inheritance event and is not always equal to declaredByID.
    if (allianceId && allianceId !== declaredById) {
      warMessage += `\nAlliance context: ${alliance}.`;
    }
    warMessage
      += '\nThis usually means a corporation left an alliance that is already at war.';

    const thumbnail = `https://images.evetech.net/corporations/${quitterId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                warMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${warMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleWarSurrenderOfferNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const ownerId1 = Number(values['ownerID1']) || 0;
    const ownerId2 = Number(values['ownerID2']) || 0;
    const negotiationId = values['warNegotiationID'] || 'unknown';
    const iskValue = Number(values['iskValue']);

    const [owner1, owner2] = await Promise.all([
      getWarEntityName(ownerId1),
      getWarEntityName(ownerId2),
    ]);
    const iskText = Number.isFinite(iskValue)
      ? ` for ${iskValue.toLocaleString('en-US')} ISK`
      : '';
    const notificationMessage = `A surrender offer was made between ${owner1} and ${owner2}${iskText}. Negotiation ID: ${negotiationId}.`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleWarSurrenderOfferNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleAcceptedSurrenderNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const characterId = Number(values['charID']) || 0;
    const entityId = Number(values['entityID']) || 0;
    const iskValue =
      values['iskValue'] === undefined
        ? Number.NaN
        : Number(values['iskValue']);
    const offeringId = values['offeringID'];

    const [characterName, entityName] = await Promise.all([
      getCharacterName(characterId),
      getWarEntityName(entityId),
    ]);
    const iskText = Number.isFinite(iskValue)
      ? ` for ${iskValue.toLocaleString('en-US')} ISK`
      : '';
    const offeringText = offeringId ? ` Offer ID: ${offeringId}.` : '';
    const notificationMessage = `A surrender offer involving ${entityName} was accepted by ${characterName}${iskText}.${offeringText}`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleAcceptedSurrenderNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCorpWarSurrenderNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const againstId = Number(values['againstID']) || 0;
    const declaredById = Number(values['declaredByID']) || 0;
    const cost =
      values['cost'] && values['cost'] !== 'null'
        ? Number(values['cost'])
        : Number.NaN;
    const delayHours =
      values['delayHours'] && values['delayHours'] !== 'null'
        ? Number(values['delayHours'])
        : Number.NaN;

    const [against, declaredBy] = await Promise.all([
      getWarEntityName(againstId),
      getWarEntityName(declaredById),
    ]);
    const terms = [
      Number.isFinite(cost) ? `${cost.toLocaleString('en-US')} ISK` : undefined,
      Number.isFinite(delayHours) ? `${delayHours} hour delay` : undefined,
    ].filter((term) => term !== undefined);
    const termsText = terms.length > 0 ? ` Terms: ${terms.join(', ')}.` : '';
    const notificationMessage = `A surrender was recorded for the war between ${declaredBy} and ${against}.${termsText}`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleCorpWarSurrenderNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleMutualWarInviteSentNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const againstId = Number(values['againstID']) || 0;
    const declaredById = Number(values['declaredByID']) || 0;
    const against = await getWarEntityName(againstId);
    const declaredBy = await getWarEntityName(declaredById);

    let expiryMessage = '';
    if (values['expireTimeStamp']) {
      try {
        const expiryDate = new Date(
          filetimeToJsTimestamp(values['expireTimeStamp'])
        );
        expiryMessage = ` It expires ${getRelativeDiscordTime(expiryDate)}.`;
      }
      catch {
        // Omit the expiry when the notification contains an invalid timestamp.
      }
    }

    const notificationMessage = `${declaredBy} sent a mutual war invitation to ${against}.${expiryMessage}`;
    const thumbnail = declaredById
      ? `https://images.evetech.net/alliances/${declaredById}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleMutualWarInviteSentNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleWarHQRemovedFromSpaceNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const declaredById = Number(values['declaredByID']) || 0;
    const againstId = Number(values['againstID']) || 0;
    const warHQ = values['warHQ'] || 'Unknown Location';

    const [declaredBy, against] = await Promise.all([
      getWarEntityName(declaredById),
      getWarEntityName(againstId),
    ]);
    const cleanWarHQ = stripHtmlTags(warHQ);

    const notificationMessage = `The designated war headquarters for the war between ${declaredBy} and ${against} no longer exists in space.\nLast known war headquarters: '${cleanWarHQ}'.`;
    const thumbnail = declaredById
      ? `https://images.evetech.net/alliances/${declaredById}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleWarEndNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);

    const declaredById = Number(values['declaredByID']) || 0;
    const againstId = Number(values['againstID']) || 0;

    const [declaredBy, against] = await Promise.all([
      getWarEntityName(declaredById),
      getWarEntityName(againstId),
    ]);

    const isInvalid = details.note.type === 'WarInvalid';
    let endDateNote = '';
    if (isInvalid) {
      let endTime = 'not provided';
      if (values['endDate']) {
        try {
          const date = new Date(filetimeToJsTimestamp(values['endDate']));
          if (Number.isNaN(date.getTime())) {
            throw new RangeError('End date is outside the valid date range');
          }
          endTime = getRelativeDiscordTime(date);
        }
        catch (error) {
          LOGGER.warning(
            `Invalid war end date for ${details.note.type}: ${String(error)}`
          );
          endTime = 'unavailable';
        }
      }
      endDateNote = `\nScheduled war end: ${endTime}`;
    }
    else if (values['endDate']) {
      try {
        const jsTs = filetimeToJsTimestamp(values['endDate']);
        endDateNote = `\nWar ended: ${getRelativeDiscordTime(new Date(jsTs))}`;
      }
      catch {
        // ignore parse errors and omit date
      }
    }

    const notificationMessage = isInvalid
      ? `The war declared by ${declaredBy} against ${against} is no longer valid.${endDateNote}`
      : `CONCORD has retracted the war between ${declaredBy} and ${against}.${endDateNote}`;

    const thumbnail = !isInvalid && declaredById
      ? `https://images.evetech.net/alliances/${declaredById}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleAllWarCorpJoinedAllianceNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const allianceId = Number(values['allianceID']) || 0;
    const corpId = Number(values['corpID']) || 0;

    const [allianceName, corpName] = await Promise.all([
      getWarEntityName(allianceId, 'alliance'),
      getWarEntityName(corpId, 'corporation'),
    ]);

    const warningMessage = `${corpName} has joined ${allianceName}. ${corpName} is enlisted in Faction Warfare.  This will expose the alliance to related engagements.`;

    const thumbnail = corpId
      ? `https://images.evetech.net/corporations/${corpId}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                warningMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${warningMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCorpNoLongerWarEligibleNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const senderId = Number(details.note.sender_id) || 0;
    const candidateCorpIds = [
      Number(values['againstID']) || 0,
      Number(values['declaredByID']) || 0,
    ].filter((id) => id > 0);

    const noLongerEligibleCorpId =
      candidateCorpIds.find((id) => id === details.corp.corpId)
      ?? candidateCorpIds.find((id) => id !== senderId)
      ?? details.corp.corpId;

    const noLongerEligibleCorpName =
      noLongerEligibleCorpId === details.corp.corpId
        ? details.corp.corpName
        : await getCorpName(noLongerEligibleCorpId);

    const notificationMessage = `${noLongerEligibleCorpName} is no longer war eligible.`;
    const thumbnail = noLongerEligibleCorpId
      ? `https://images.evetech.net/corporations/${noLongerEligibleCorpId}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function handleCorpBecameWarEligibleNotification(
  details: NotificationDetails
) {
  try {
    const notificationMessage = `${details.corp.corpName} is now war eligible.`;
    const thumbnail = `https://images.evetech.net/corporations/${details.corp.corpId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        let content;
        const role = details.role_to_mention(thisChannel);
        if (role) {
          content = `<@&${role}>`;
        }

        await sendMessage(
          channel,
          {
            content,
            embeds: [
              generateGeneralNotificationEmbed(
                details.colour,
                details.message,
                notificationMessage,
                details.note.timestamp,
                details.corp.corpName,
                thumbnail
              ),
            ],
          },
          `War Notification: ${notificationMessage}`
        );
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occurred in handleNotification for ${details.message}. Body: ${details.note.text}\n`
      + String(error)
    );
  }
}

async function getWarEntityName(
  entityId: number,
  preferredType?: 'alliance' | 'corporation'
) {
  if (!entityId) {
    return 'Unknown Entity';
  }

  const lookupAlliance = async () => {
    const { data: allianceResult } = await warEntityLookupEsi.getAlliance({
      alliance_id: entityId,
    });
    if (allianceResult?.name) {
      return `${allianceResult.name} (Alliance)`;
    }
    return undefined;
  };

  const lookupCorporation = async () => {
    const { data: corpResult } = await warEntityLookupEsi.getCorporation({
      corporation_id: entityId,
    });
    if (corpResult?.name) {
      return `${corpResult.name} (Corporation)`;
    }
    return undefined;
  };

  const orderedLookups =
    preferredType === 'corporation'
      ? [lookupCorporation, lookupAlliance]
      : [lookupAlliance, lookupCorporation];

  for (const lookup of orderedLookups) {
    try {
      const name = await lookup();
      if (name) {
        return name;
      }
    }
    catch (error) {
      LOGGER.debug(
        `War entity lookup failed for ${entityId}: ${error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  return `Unknown Entity (${entityId})`;
}

async function handleTowerNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);

    const typeName = await getItemName(values['typeID']);
    const moonName = await getMoonName(values['moonID']);
    const systemName = await getSystemName(values['solarSystemID']);
    const regionName = await getRegionNameFromSystemId(values['solarSystemID']);

    let builtMessage = `What: ${typeName}
Where: Planet ${moonName
        .replace(systemName, '')
        .trim()} in ${systemName} (${regionName})`;

    let fuelMessage = false;
    let statusMessage = false;

    const wantedTypeID = values['  typeID'];
    const wantedQuantity = Number(values['- quantity']);

    if (wantedQuantity && wantedTypeID) {
      // POS wants something
      const itemName = await getItemName(wantedTypeID); // spaces are required
      builtMessage
        += `\n${wantedQuantity} ${itemName}${wantedQuantity === 1 ? '' : 's'
        } remain${wantedQuantity === 1 ? 's' : ''}`;
      fuelMessage = true;
    }

    if (values['aggressorID']) {
      // POS under attack
      builtMessage += await generateTowerAggressorStatement(values);
      builtMessage += generateDefenceLevelsStatement(values, 100); // POS Tower gives percentages as 0-1
      statusMessage = true;
    }

    const thumbnail = `https://images.evetech.net/types/${values['typeID']}/render?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);

        if (
          (thisChannel.starbaseFuel && fuelMessage)
          || (thisChannel.starbaseStatus && statusMessage)
        ) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  builtMessage,
                  details.note.timestamp,
                  details.corp.corpName,
                  thumbnail
                ),
              ],
            },
            `Structure Notification: ${builtMessage}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

// Tower notifications give shield/armor/hull values as numbers between 0 and 1, so convert to percentage with 1 decimal place
// Structure notifications give shield/armor/hull values as numbers between 0 and 100, so convert to percentage with 1 decimal place
function formatPercentage(
  percentageString: string,
  multiplier: number
): string {
  const percentage = Number.parseFloat(percentageString);
  if (Number.isNaN(percentage)) {
    return percentageString; // Return original string if it's not a valid number
  }
  return `${Math.round(percentage * 10 * multiplier) / 10}%`;
}

async function generateStructureAggressorStatement(values: {
  [key: string]: string;
}) {
  const aggressor_id = Number(values['aggressorID'] || values['charID']) || 0;
  if (!aggressor_id) {
    return '';
  }
  let aggressorCharName = 'Unknown Character';
  try {
    aggressorCharName = await getCharacterName(aggressor_id);
  }
  catch (error) {
    LOGGER.warning(
      `Could not resolve attacking character ${aggressor_id}: ${error instanceof Error ? error.message : JSON.stringify(error)}`
    );
  }
  const corpName = values['aggressorCorpID']
    ? await getCorpName(values['aggressorCorpID'])
    : values['corpName'] || 'Unknown Corporation';
  const allianceName = values['aggressorAllianceID']
    ? await getAllianceName(values['aggressorAllianceID'])
    : values['allianceName'] || 'Unknown Alliance';

  return generateAggressorStatement(
    aggressor_id,
    aggressorCharName,
    corpName,
    allianceName
  );
}

async function generateTowerAggressorStatement(values: {
  [key: string]: string;
}) {
  const aggressor_id = Number(values['aggressorID']) || 0;
  if (!aggressor_id) {
    return '';
  }
  const aggressorCharName = await getCharacterName(aggressor_id);
  const corpName = await getCorpName(values['aggressorCorpID']);
  const allianceName = await getAllianceName(values['aggressorAllianceID']);

  return generateAggressorStatement(
    aggressor_id,
    aggressorCharName,
    corpName,
    allianceName
  );
}

async function generateAggressorStatement(
  aggressorID: string | number,
  aggressorCharName: string,
  corpName: string,
  allianceName: string
) {
  return `
  
Who: [${aggressorCharName}](https://zkillboard.com/character/${aggressorID}/)
Corporation: [${corpName}](${dotLanCorpURL}${corpName.replaceAll(' ', '_')})
Alliance: [${allianceName}](${dotLanAllianceURL}${allianceName.replaceAll(
    ' ',
    '_'
  )})`;
}

function generateDefenceLevelsStatement(
  values: { [key: string]: string },
  multiplier: number
) {
  const shieldPercentage = values['shieldPercentage'] || values['shieldValue'];
  const armorPercentage = values['armorPercentage'] || values['armorValue'];
  const hullPercentage = values['hullPercentage'] || values['hullValue'];

  if (
    shieldPercentage != undefined
    && armorPercentage != undefined
    && hullPercentage != undefined
  ) {
    return `
    
Shield: ${formatPercentage(
      shieldPercentage,
      multiplier
    )} | Armor: ${formatPercentage(
      armorPercentage,
      multiplier
    )} | Hull: ${formatPercentage(hullPercentage, multiplier)}`;
  }
  return '';
}

function stripHtmlTags(war_HQ: string) {
  return war_HQ.replaceAll(/<[^>]*>/g, '');
}
function formatOreVolume(volume: number) {
  // format with commas as thousand separators with 0 decimal places, then add m³ at the end
  const displayVolume = Math
    .round(volume)
    .toLocaleString(
      'en-US',
      {
        maximumFractionDigits: 0,
      }
    );
  return `${displayVolume} m³`;
}

function filetimeToJsTimestamp(filetime: string | bigint): number {
  const filetimeBigInt = BigInt(filetime);
  return Number(filetimeBigInt / 10000n - 11644473600000n);
}

function isoToFiletime(isoString: string): bigint {
  // Parse ISO to JS timestamp (ms since 1970)
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError('Invalid ISO timestamp');
  }

  const jsMs = BigInt(date.getTime());

  // Convert: ms → 100ns ticks, add FILETIME epoch offset
  return (jsMs + 11644473600000n) * 10000n;
}

// Handler for SovStructureReinforced notification
async function handleSovStructureReinforcedNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const solarsystemID = Number(values['solarSystemID']) || 0;
    const systemName = await getSystemName(solarsystemID);
    const regionName = await getRegionNameFromSystemId(solarsystemID);
    const decloakTime = values['decloakTime'];
    let decloakTimeStr = '';
    if (decloakTime) {
      // decloakTime is a filetime (100ns since 1601-01-01 UTC)
      const decloakDate = new Date(filetimeToJsTimestamp(decloakTime));
      decloakTimeStr = `Command nodes will begin decloaking ${getRelativeDiscordTime(
        decloakDate
      )}`;
    }
    let dotLanLink = 'Unknown System';
    if (solarsystemID) {
      dotLanLink = `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(
        ' ',
        '_'
      )})`;
    }
    const messageDetail = `The Sovereignty Hub in ${dotLanLink} (${regionName}) has been reinforced by hostile forces.\n${decloakTimeStr}`;

    const allianceId = values['sender_id'];
    const allianceName = await getAllianceName(allianceId);

    const thumbnail = `https://images.evetech.net/alliances/${allianceId}/logo?size=64`;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (details.structureStateMessage && thisChannel.structureStatus) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }
          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  allianceName,
                  thumbnail
                ),
              ],
            },
            `Sov Structure Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleSovStructureReinforcedNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleSovCommandNodeEventStartedNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const solarsystemID = Number(values['solarSystemID']) || 0;
    const systemName = await getSystemName(solarsystemID);
    const regionName = await getRegionNameFromSystemId(solarsystemID);
    const dotLanLink = solarsystemID
      ? `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(' ', '_')})`
      : 'Unknown System';
    const messageDetail = `A sovereignty command node event has started in ${dotLanLink} (${regionName}).`;
    const allianceId = Number(details.note.sender_id) || 0;
    const allianceName = await getAllianceName(allianceId);
    const thumbnail = allianceId
      ? `https://images.evetech.net/alliances/${allianceId}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (details.structureStateMessage && thisChannel.structureStatus) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  allianceName,
                  thumbnail
                ),
              ],
            },
            `Sov Command Node Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleSovCommandNodeEventStartedNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleSovAllClaimAquiredNotification(
  details: NotificationDetails
) {
  try {
    const values = parseNotificationText(details.note.text);
    const allianceId = Number(values['allianceID']) || 0;
    const corporationId = Number(values['corpID']) || 0;
    const solarsystemID = Number(values['solarSystemID']) || 0;
    const systemName = await getSystemName(solarsystemID);
    const regionName = await getRegionNameFromSystemId(solarsystemID);
    const dotLanLink = solarsystemID
      ? `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(' ', '_')})`
      : 'Unknown System';
    const allianceName = await getAllianceName(allianceId);
    const corporationName = corporationId
      ? await getCorpName(corporationId)
      : details.corp.corpName;
    const messageDetail = `${corporationName} has acquired a sovereignty claim for ${allianceName} in ${dotLanLink} (${regionName}).`;
    const thumbnail = allianceId
      ? `https://images.evetech.net/alliances/${allianceId}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (details.structureStateMessage && thisChannel.structureStatus) {
          await sendMessage(
            channel,
            {
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  allianceName,
                  thumbnail
                ),
              ],
            },
            `Sov Claim Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleSovAllClaimAquiredNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}

async function handleSovAllClaimLostNotification(details: NotificationDetails) {
  try {
    const values = parseNotificationText(details.note.text);
    const allianceId = Number(values['allianceID']) || 0;
    const corporationId = Number(values['corpID']) || 0;
    const solarsystemID = Number(values['solarSystemID']) || 0;
    const systemName = await getSystemName(solarsystemID);
    const regionName = await getRegionNameFromSystemId(solarsystemID);
    const dotLanLink = solarsystemID
      ? `[${systemName}](${DOTLAN_MAP_URL}${systemName.replaceAll(' ', '_')})`
      : 'Unknown System';
    const allianceName = await getAllianceName(allianceId);
    const corporationName = corporationId
      ? await getCorpName(corporationId)
      : details.corp.corpName;
    const messageDetail = `${corporationName} has lost a sovereignty claim for ${allianceName} in ${dotLanLink} (${regionName}).`;
    const thumbnail = allianceId
      ? `https://images.evetech.net/alliances/${allianceId}/logo?size=64`
      : undefined;

    for (const channelId of details.corp.channelIds) {
      const channel = details.client.channels.cache.get(channelId);
      if (channel instanceof TextChannel) {
        const thisChannel = data.channelFor(channel);
        if (details.structureStateMessage && thisChannel.structureStatus) {
          let content;
          const role = details.role_to_mention(thisChannel);
          if (role) {
            content = `<@&${role}>`;
          }

          await sendMessage(
            channel,
            {
              content,
              embeds: [
                generateGeneralNotificationEmbed(
                  details.colour,
                  details.message,
                  messageDetail,
                  details.note.timestamp,
                  allianceName,
                  thumbnail
                ),
              ],
            },
            `Sov Claim Notification: ${details.message}`
          );
        }
      }
    }
  }
  catch (error) {
    LOGGER.error(
      `An error occured in handleSovAllClaimLostNotification for ${details.message}. Body: ${details.note.text}%n`
      + String(error)
    );
  }
}
