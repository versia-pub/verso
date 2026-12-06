import type { Migration } from "kysely/migration";
import { jobs } from "./0001_jobs.ts";
import { keptJobs } from "./0002_kept_jobs.ts";
import { accounts } from "./0003_accounts.ts";
import { apps } from "./0004_apps.ts";
import { oauthFlows } from "./0005_oauth_flows.ts";
import { accessTokens } from "./0006_access_tokens.ts";
import { flowFormTokens } from "./0007_flow_form_tokens.ts";
import { rateLimits } from "./0008_rate_limits.ts";
import { instances } from "./0009_instances.ts";
import { instanceKeys } from "./0010_instance_keys.ts";
import { accountProfiles } from "./0011_account_profiles.ts";
import { accountRichText } from "./0012_account_rich_text.ts";
import { roles } from "./0013_roles.ts";
import { media } from "./0014_media.ts";
import { remoteAccounts } from "./0015_remote_accounts.ts";
import { domainBlocks } from "./0016_domain_blocks.ts";
import { jobGroups } from "./0017_job_groups.ts";
import { instanceReachability } from "./0018_instance_reachability.ts";
import { jobClaims } from "./0019_job_claims.ts";
import { usedCodes } from "./0020_used_codes.ts";
import { follows } from "./0021_follows.ts";
import { notes } from "./0022_notes.ts";
import { remoteNotes } from "./0023_remote_notes.ts";
import { noteVersions } from "./0024_note_versions.ts";
import { notesByQuote } from "./0025_notes_by_quote.ts";
import { moreIndexes } from "./0026_more_indexes.ts";
import { likes } from "./0027_likes.ts";
import { remoteLikes } from "./0028_remote_likes.ts";
import { shares } from "./0029_shares.ts";
import { emojis } from "./0030_emojis.ts";
import { localEmojis } from "./0031_local_emojis.ts";
import { reactions } from "./0032_reactions.ts";
import { remoteReactions } from "./0033_remote_reactions.ts";
import { instanceMessaging } from "./0034_instance_messaging.ts";
import { blocks } from "./0035_blocks.ts";
import { mutes } from "./0036_mutes.ts";
import { notePins } from "./0037_note_pins.ts";
import { accountNotes } from "./0038_account_notes.ts";
import { accountDomainBlocks } from "./0039_account_domain_blocks.ts";
import { remoteNoteTotals } from "./0040_remote_note_totals.ts";
import { uploads } from "./0041_uploads.ts";
import { noteMedia } from "./0042_note_media.ts";
import { versionMedia } from "./0043_version_media.ts";
import { keptAttachments } from "./0044_kept_attachments.ts";
import { jobPauses } from "./0045_job_pauses.ts";
import { unreachableSince } from "./0046_unreachable_since.ts";
import { publicTimelines } from "./0047_public_timelines.ts";
import { mediaFit } from "./0048_media_fit.ts";
import { ownEmojis } from "./0049_own_emojis.ts";
import { notifications } from "./0050_notifications.ts";
import { notificationGroups } from "./0051_notification_groups.ts";
import { markers } from "./0052_markers.ts";
import { vapidKeys } from "./0053_vapid_keys.ts";
import { pushSubscriptions } from "./0054_push_subscriptions.ts";
import { noteSearch } from "./0055_note_search.ts";
import { accountSearch } from "./0056_account_search.ts";
import { hashtagIndexes } from "./0057_hashtag_indexes.ts";
import { reactionsByAccount } from "./0058_reactions_by_account.ts";
import { bookmarks } from "./0059_bookmarks.ts";
import { threadMutes } from "./0060_thread_mutes.ts";
import { endorsements } from "./0061_endorsements.ts";
import { tags } from "./0062_tags.ts";
import { featuredTags } from "./0063_featured_tags.ts";
import { tagFollows } from "./0064_tag_follows.ts";
import { lists } from "./0065_lists.ts";
import { filters } from "./0066_filters.ts";
import { conversations } from "./0067_conversations.ts";
import { notificationPolicies } from "./0068_notification_policies.ts";
import { notificationPermissions } from "./0069_notification_permissions.ts";
import { polls } from "./0070_polls.ts";
import { endedPolls } from "./0071_ended_polls.ts";
import { scheduledNotes } from "./0072_scheduled_notes.ts";
import { scheduledNoteMedia } from "./0073_scheduled_note_media.ts";
import { reports } from "./0074_reports.ts";
import { remoteReports } from "./0075_remote_reports.ts";
import { announcements } from "./0076_announcements.ts";
import { announcementReactions } from "./0077_announcement_reactions.ts";
import { trends } from "./0078_trends.ts";
import { suggestionDismissals } from "./0079_suggestion_dismissals.ts";
import { previewCards } from "./0080_preview_cards.ts";
import { trendingLinks } from "./0081_trending_links.ts";
import { attributionDomains } from "./0082_attribution_domains.ts";
import { profileTabs } from "./0083_profile_tabs.ts";
import { policyForBots } from "./0084_policy_for_bots.ts";
import { claimsByTime } from "./0085_claims_by_time.ts";
import { deadLetterIndex } from "./0086_dead_letter_index.ts";
import { deliveryBodies } from "./0087_delivery_bodies.ts";
import { htmlVersions } from "./0088_html_versions.ts";
import { suspensions } from "./0089_suspensions.ts";
import { silences } from "./0090_silences.ts";
import { accountDeletions } from "./0091_account_deletions.ts";
import { remoteNotePruning } from "./0092_remote_note_pruning.ts";
import { remoteAccountPruning } from "./0093_remote_account_pruning.ts";
import { previewCardPruning } from "./0094_preview_card_pruning.ts";
import { remoteMediaCache } from "./0095_remote_media_cache.ts";
import { remoteMediaPruning } from "./0096_remote_media_pruning.ts";
import { standardPushes } from "./0097_standard_pushes.ts";
import { replyBackfills } from "./0098_reply_backfills.ts";
import { asyncRefreshes } from "./0099_async_refreshes.ts";
import { accountMoves } from "./0100_account_moves.ts";
import { publicApps } from "./0101_public_apps.ts";
import { reportResolvers } from "./0102_report_resolvers.ts";
import { domainBlockIds } from "./0103_domain_block_ids.ts";
import { webPreferences } from "./0104_web_preferences.ts";
import { versiaIds } from "./0105_versia_ids.ts";
import { userProfiles } from "./0106_user_profiles.ts";
import { accountUpdatedAt } from "./0107_account_updated_at.ts";
import { noteUrlUpdatedAt } from "./0108_note_url_updated_at.ts";
import { pollBallots } from "./0109_poll_ballots.ts";
import { deletedEntities } from "./0110_deleted_entities.ts";
import { moveSubscribers } from "./0111_move_subscribers.ts";
import { flowFormTokenRequired } from "./0112_flow_form_token_required.ts";
import { reportNotifications } from "./0113_report_notifications.ts";
import { idempotencyKeys } from "./0114_idempotency_keys.ts";
import { metadataFailures } from "./0115_metadata_failures.ts";
import { mediaStill } from "./0116_media_still.ts";

/**
 * Every migration, by name. Names start with a four-digit number, since they run in name order. A
 * migration never changes once released; fix mistakes in a new one.
 */
export const migrations: Record<string, Migration> = {
    "0001_jobs": jobs,
    "0002_kept_jobs": keptJobs,
    "0003_accounts": accounts,
    "0004_apps": apps,
    "0005_oauth_flows": oauthFlows,
    "0006_access_tokens": accessTokens,
    "0007_flow_form_tokens": flowFormTokens,
    "0008_rate_limits": rateLimits,
    "0009_instances": instances,
    "0010_instance_keys": instanceKeys,
    "0011_account_profiles": accountProfiles,
    "0012_account_rich_text": accountRichText,
    "0013_roles": roles,
    "0014_media": media,
    "0015_remote_accounts": remoteAccounts,
    "0016_domain_blocks": domainBlocks,
    "0017_job_groups": jobGroups,
    "0018_instance_reachability": instanceReachability,
    "0019_job_claims": jobClaims,
    "0020_used_codes": usedCodes,
    "0021_follows": follows,
    "0022_notes": notes,
    "0023_remote_notes": remoteNotes,
    "0024_note_versions": noteVersions,
    "0025_notes_by_quote": notesByQuote,
    "0026_more_indexes": moreIndexes,
    "0027_likes": likes,
    "0028_remote_likes": remoteLikes,
    "0029_shares": shares,
    "0030_emojis": emojis,
    "0031_local_emojis": localEmojis,
    "0032_reactions": reactions,
    "0033_remote_reactions": remoteReactions,
    "0034_instance_messaging": instanceMessaging,
    "0035_blocks": blocks,
    "0036_mutes": mutes,
    "0037_note_pins": notePins,
    "0038_account_notes": accountNotes,
    "0039_account_domain_blocks": accountDomainBlocks,
    "0040_remote_note_totals": remoteNoteTotals,
    "0041_uploads": uploads,
    "0042_note_media": noteMedia,
    "0043_version_media": versionMedia,
    "0044_kept_attachments": keptAttachments,
    "0045_job_pauses": jobPauses,
    "0046_unreachable_since": unreachableSince,
    "0047_public_timelines": publicTimelines,
    "0048_media_fit": mediaFit,
    "0049_own_emojis": ownEmojis,
    "0050_notifications": notifications,
    "0051_notification_groups": notificationGroups,
    "0052_markers": markers,
    "0053_vapid_keys": vapidKeys,
    "0054_push_subscriptions": pushSubscriptions,
    "0055_note_search": noteSearch,
    "0056_account_search": accountSearch,
    "0057_hashtag_indexes": hashtagIndexes,
    "0058_reactions_by_account": reactionsByAccount,
    "0059_bookmarks": bookmarks,
    "0060_thread_mutes": threadMutes,
    "0061_endorsements": endorsements,
    "0062_tags": tags,
    "0063_featured_tags": featuredTags,
    "0064_tag_follows": tagFollows,
    "0065_lists": lists,
    "0066_filters": filters,
    "0067_conversations": conversations,
    "0068_notification_policies": notificationPolicies,
    "0069_notification_permissions": notificationPermissions,
    "0070_polls": polls,
    "0071_ended_polls": endedPolls,
    "0072_scheduled_notes": scheduledNotes,
    "0073_scheduled_note_media": scheduledNoteMedia,
    "0074_reports": reports,
    "0075_remote_reports": remoteReports,
    "0076_announcements": announcements,
    "0077_announcement_reactions": announcementReactions,
    "0078_trends": trends,
    "0079_suggestion_dismissals": suggestionDismissals,
    "0080_preview_cards": previewCards,
    "0081_trending_links": trendingLinks,
    "0082_attribution_domains": attributionDomains,
    "0083_profile_tabs": profileTabs,
    "0084_policy_for_bots": policyForBots,
    "0085_claims_by_time": claimsByTime,
    "0086_dead_letter_index": deadLetterIndex,
    "0087_delivery_bodies": deliveryBodies,
    "0088_html_versions": htmlVersions,
    "0089_suspensions": suspensions,
    "0090_silences": silences,
    "0091_account_deletions": accountDeletions,
    "0092_remote_note_pruning": remoteNotePruning,
    "0093_remote_account_pruning": remoteAccountPruning,
    "0094_preview_card_pruning": previewCardPruning,
    "0095_remote_media_cache": remoteMediaCache,
    "0096_remote_media_pruning": remoteMediaPruning,
    "0097_standard_pushes": standardPushes,
    "0098_reply_backfills": replyBackfills,
    "0099_async_refreshes": asyncRefreshes,
    "0100_account_moves": accountMoves,
    "0101_public_apps": publicApps,
    "0102_report_resolvers": reportResolvers,
    "0103_domain_block_ids": domainBlockIds,
    "0104_web_preferences": webPreferences,
    "0105_versia_ids": versiaIds,
    "0106_user_profiles": userProfiles,
    "0107_account_updated_at": accountUpdatedAt,
    "0108_note_url_updated_at": noteUrlUpdatedAt,
    "0109_poll_ballots": pollBallots,
    "0110_deleted_entities": deletedEntities,
    "0111_move_subscribers": moveSubscribers,
    "0112_flow_form_token_required": flowFormTokenRequired,
    "0113_report_notifications": reportNotifications,
    "0114_idempotency_keys": idempotencyKeys,
    "0115_metadata_failures": metadataFailures,
    "0116_media_still": mediaStill,
};
