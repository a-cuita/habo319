/**
 * Backend for HABO's litter page (S3-P20, the litter class's step 1): an Apps
 * Script web app bound to its own Google Sheet, which holds all of the data
 * so it can be read, audited and hand-edited directly, as the volunteer
 * check-in's does. The check-in's Sheet is only read, to match an account to
 * its volunteer record. Deployed with clasp (see README.md).
 *
 * The page on GitHub Pages POSTs JSON (sent as text/plain) and gets back
 * { success: true, data } or { success: false, error }. Opened on the web
 * app's own link (its dev link, while it's tried), the same page is served
 * here and calls api() through google.script.run.
 */

var SERVICE_NAME = 'HABO litter page';

// Tabs the backend keeps in the Sheet, created on first use. Columns are
// found by their place, listed in ACCOUNT_COL and DEVICE_COL (Accounts.js).
var TABS = {
  settings: {
    name: 'Settings',
    // What it does (S5-P13, |C762): each setting explained, filled in where it's blank.
    header: ['Setting', 'Value', 'What it does'],
    widths: [220, 640, 420]
  },
  // One row per litter tracking account (Q257, Q262): set up once, on the
  // litter page, the first time someone opens it (Q263), with an email and
  // no phone (Oct 23, in chat). The waiver columns are the latest signing.
  // Its columns are found by their headings (S7-P1), so ones no longer used
  // can be deleted by hand: Signed name and Signature (Waiver Signatures
  // keeps every signing, |Q843 (a)), and First quest and First quest finished
  // (the Quests tab holds them, |Q842 (a)). XP, Level and Levels reached:
  // each player's total and level, written with their XP tab (S7-P1, |Q754).
  accounts: {
    name: 'Accounts',
    byName: true,
    header: ['Account ID', 'Created', 'First name', 'Last name', 'Email', 'Handle', 'Map shows', '18 or older',
      'Waiver signed', 'Waiver', 'Waiver fingerprint', 'Check-in volunteer', 'Updated', 'Status',
      'Safety gear', 'Safety gear confirmed', 'XP', 'Level', 'Levels reached', 'Quests taken', 'Business or organization', 'Sponsor', 'Title', 'Who shows collecting',
      // What's moved to the archive (S7-P3, |Q927 (a)): added to what's live, for badges and volunteer hours.
      'Archived walks', 'Archived pounds', 'Archived miles', 'Archived hours', 'Archived for badges'],
    widths: [90, 150, 130, 130, 220, 150, 100, 90, 150, 280, 130, 130, 150, 80, 260, 150, 80, 60, 320, 320, 200, 80, 200, 90, 100, 110, 100, 100, 320],
    formats: { 2: 'yyyy-mm-dd h:mm', 6: '@', 9: 'yyyy-mm-dd h:mm', 13: 'yyyy-mm-dd h:mm', 15: '@', 16: 'yyyy-mm-dd h:mm', 19: '@', 20: '@', 23: '@', 29: '@' }
  },
  // Every time someone signs the waiver: setting up, and again each time its
  // words change (Oct 23, in chat), with whether their emailed copy went.
  signatures: {
    name: 'Waiver Signatures',
    header: ['Signed', 'Account ID', 'Name', 'Email', 'Waiver', 'Waiver fingerprint', 'Signed name', 'Signature', 'Copy emailed'],
    widths: [150, 90, 180, 220, 280, 130, 180, 280, 220],
    formats: { 1: 'yyyy-mm-dd h:mm' }
  },
  // One row per phone or browser an account is signed in on. Only a
  // fingerprint of each sign-in's secret is kept, never the secret itself.
  devices: {
    name: 'Devices',
    header: ['Device ID', 'Account ID', 'Secret fingerprint', 'Signed in', 'Last used', 'How', 'Signed out'],
    widths: [90, 90, 420, 150, 150, 160, 150],
    formats: { 4: 'yyyy-mm-dd h:mm', 5: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm' }
  },
  // Collecting (S3-P21): one row per collection, one per stretch, and the
  // litter types (Collect.js). Hidden from the map (S3-P22, Q319): when, and
  // by whom, HABO's staff took a collection off the public map. Plan and XP
  // (Oct 24, in chat): the plan it started from, and the XP it earned.
  collections: {
    name: 'Collections',
    header: ['Collection ID', 'Account ID', 'Handle', 'Started', 'Start cell', 'Ended', 'End cell', 'Status', 'Stretches',
      'Pounds', 'Miles', 'Active minutes', 'Volunteer hours', 'Hours note', 'Last pressed', 'Updated', 'Key', 'Hidden from the map', 'Hidden by',
      'Plan', 'XP', 'Discard reason', 'GPX track', 'Check-ins', 'Recording started', 'Simulated', 'Shared with admins', 'Carrying'],
    widths: [100, 90, 140, 150, 130, 150, 130, 120, 80, 80, 80, 100, 110, 260, 150, 150, 120, 150, 220, 90, 60, 220, 200, 200, 150, 90, 130, 260],
    formats: { 4: 'yyyy-mm-dd h:mm', 5: '@', 6: 'yyyy-mm-dd h:mm', 7: '@', 15: 'yyyy-mm-dd h:mm', 16: 'yyyy-mm-dd h:mm', 17: '@', 18: 'yyyy-mm-dd h:mm', 20: '@', 23: '@', 24: '@', 25: 'yyyy-mm-dd h:mm:ss' }
  },
  // Turnarounds (Oct 24, in chat): where the stretch turned back, with no
  // weighing and no new stretch.
  stretches: {
    name: 'Stretches',
    header: ['Stretch ID', 'Collection ID', 'Account ID', 'Number', 'Started', 'Ended', 'Cells', 'Street miles', 'Off-street miles',
      'Active minutes', 'Paused minutes', 'Break minutes', 'Break where', 'Scale (lb)', 'New bag', 'Pounds', 'CPUE', 'Litter Index',
      'Litter types', 'Visual rating', 'Discarded', 'Past sunset', 'From track', 'Received', 'Key', 'Break question', 'Turnarounds',
      'Discard reason', 'Litter pulse cell', 'No reading because'],
    widths: [90, 100, 90, 70, 150, 150, 300, 90, 100, 100, 100, 100, 120, 80, 70, 80, 80, 90, 300, 90, 80, 90, 80, 150, 120, 110, 200, 220, 120, 260],
    formats: { 5: 'yyyy-mm-dd h:mm', 6: 'yyyy-mm-dd h:mm', 7: '@', 13: '@', 24: 'yyyy-mm-dd h:mm', 25: '@', 27: '@', 28: '@', 29: '@', 30: '@' }
  },
  // Plans (Oct 24, in chat): the stretches someone means to collect, made
  // before they start (Plan.js). Each stretch's cells and turnarounds are
  // split by " / ". Collection: the last one it started (Replaced on rows from
  // before plans could be picked again, Oct 31). Name: the player's, or empty.
  // Deleted: when the player deleted it; the row stays, for the record.
  plans: {
    name: 'Plans',
    // Kind and Outline (S5-P19, |C788): a private segment drawn as a field,
    // by its corners, keeps them, so submitting it needs no redrawing.
    header: ['Plan ID', 'Account ID', 'Created', 'Stretches', 'Cells', 'Turnarounds', 'Miles', 'Collection', 'Updated', 'Name', 'Deleted', 'Kind', 'Outline'],
    widths: [90, 90, 150, 80, 420, 220, 80, 110, 150, 200, 150, 80, 300],
    formats: { 3: 'yyyy-mm-dd h:mm', 5: '@', 6: '@', 8: '@', 9: 'yyyy-mm-dd h:mm', 10: '@', 11: 'yyyy-mm-dd h:mm', 12: '@', 13: '@' }
  },
  // Accepted segments (S5-P3): a player's plan, proposed; HABO's staff accept
  // it by typing Yes under Accepted (Q527); Kind is Path or Field (Q533). Its
  // rates in the next tab, a simulated walk's marked Simulated (Q529).
  segments: {
    name: 'Segments',
    header: ['Segment ID', 'Name', 'Proposed by', 'Proposed', 'Plan', 'Squares', 'Miles', 'Accepted', 'Note', 'Kind', 'Outline'],
    widths: [90, 220, 90, 150, 80, 420, 70, 80, 260, 70, 420],
    formats: { 4: 'yyyy-mm-dd h:mm', 5: '@', 6: '@', 8: '@', 11: '@' }
  },
  // Each segment's archived collections (S7-P3): how many, and where its
  // clock and the pounds toward its next rate stood after them, so its rates
  // go on exactly; who collected it first, and who gave its first rate.
  archivedSegments: {
    name: 'Archived segments',
    header: ['Segment ID', 'Collections archived', 'Clock', 'Carry (lb)', 'Carry known', 'First collected by', 'First rate by', 'Updated'],
    widths: [90, 140, 150, 90, 90, 160, 160, 150],
    formats: { 3: 'yyyy-mm-dd h:mm:ss', 6: '@', 7: '@', 8: 'yyyy-mm-dd h:mm' }
  },
  rates: {
    name: 'Segment rates',
    header: ['Segment ID', 'Collection ID', 'Collected', 'Pounds', 'Miles', 'Days', 'Rate (lb per mile per day)', 'Squares covered (%)', 'Simulated', 'Not counted'],
    widths: [90, 100, 150, 70, 70, 60, 170, 130, 90, 360],
    formats: { 3: 'yyyy-mm-dd h:mm' }
  },
  // The published work our decisions lean on (S5-P3, Q520), kept so it can
  // be shown later as info.
  sources: {
    name: 'Sources',
    header: ['Source', 'Link', 'Used for', 'Our reasoning', 'Date', 'Card'],
    widths: [320, 260, 260, 360, 100, 80]
  },
  types: {
    name: 'Litter Types',
    header: ['Litter type', 'Added by', 'Status', 'Added'],
    widths: [260, 90, 160, 150],
    formats: { 4: 'yyyy-mm-dd h:mm' }
  },
  // Simulated walks (S5-U2, Nov 3): one row per simulated walk, with the ids
  // of its rows on the other tabs, which are coloured orange so they're easy
  // to find and delete by hand. Kept up to date by the app.
  simulations: {
    name: 'Simulations',
    header: ['Collection ID', 'Account ID', 'Started', 'Status', 'Shared with admins', 'Stretches', 'Segment rates', 'Changes rows', 'Updated'],
    widths: [100, 90, 150, 100, 130, 260, 200, 120, 150],
    formats: { 3: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm' }
  },
  // Levels for the litter class (S5-P4, |Q595): one row for each range of
  // levels, with its XP for each level. Rows are added and deleted by hand,
  // or in Admin Mode's Settings (S5-P29).
  levels: {
    name: 'Levels',
    header: ['From level', 'To level', 'XP per level'],
    widths: [100, 100, 110]
  },
  // Litter Class Skills (S5-P29, |Q612, |Q631 (a)): one row for each skill,
  // with the level it opens at (0: open to everyone). Changed here by hand,
  // or in Admin Mode's Settings, Levels and class skills.
  skills: {
    name: 'Class Skills',
    header: ['Skill', 'Level', 'What it does'],
    widths: [260, 70, 480]
  },
  // The admins' forum (S5-P28, Forum.js): its topics, their replies, the
  // votes on Decisions, every move on a topic, and when each admin last read
  // each topic.
  forumTopics: {
    name: 'Forum Topics',
    header: ['Topic ID', 'Kind', 'Title', 'State', 'Opened by', 'Opened', 'Updated', 'Text', 'Report of', 'Link', 'Vote closes'],
    widths: [80, 100, 280, 100, 90, 150, 150, 420, 90, 80, 100],
    formats: { 3: '@', 6: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm', 8: '@', 11: '@' }
  },
  forumReplies: {
    name: 'Forum Replies',
    header: ['Reply ID', 'Topic ID', 'By', 'Written', 'Text'],
    widths: [80, 80, 90, 150, 520],
    formats: { 4: 'yyyy-mm-dd h:mm', 5: '@' }
  },
  forumVotes: {
    name: 'Forum Votes',
    header: ['Topic ID', 'Account ID', 'Vote', 'Voted'],
    widths: [80, 90, 90, 150],
    formats: { 4: 'yyyy-mm-dd h:mm' }
  },
  forumHistory: {
    name: 'Forum History',
    header: ['Time', 'Topic ID', 'By', 'Move', 'From', 'To', 'Note'],
    widths: [150, 80, 90, 130, 100, 100, 360],
    formats: { 1: 'yyyy-mm-dd h:mm', 7: '@' }
  },
  // Each admin's email digest (S5-P28 round 2): Off, Daily or Weekly, when
  // they were asked, the cutoff, when it last went, and how that went.
  forumDigest: {
    name: 'Forum Digest',
    header: ['Account ID', 'Digest', 'Asked', 'Since', 'Last sent', 'Last result'],
    widths: [90, 80, 150, 150, 150, 320],
    formats: { 3: 'yyyy-mm-dd h:mm', 4: 'yyyy-mm-dd h:mm', 5: 'yyyy-mm-dd h:mm', 6: '@' }
  },
  // gchat in the rolling history (S6-P38, |Q764 (a)): a line each, to everyone
  // signed in; a reported line is marked, and an admin's Remove hides it.
  gchat: {
    name: 'Gchat',
    header: ['Line ID', 'Account ID', 'Written', 'Text', 'Removed by', 'Removed', 'Reported by', 'Reported'],
    widths: [80, 90, 150, 420, 90, 150, 120, 150],
    formats: { 3: 'yyyy-mm-dd h:mm', 6: 'yyyy-mm-dd h:mm', 8: 'yyyy-mm-dd h:mm' }
  },
  // tell: a line one player writes to one other (S7-P10, |Q763 (b), |Q893).
  tells: {
    name: 'Tells',
    header: ['Tell ID', 'From', 'To', 'Written', 'Text', 'Removed by', 'Removed', 'Reported by', 'Reported'],
    widths: [80, 90, 90, 150, 420, 90, 150, 90, 150],
    formats: { 4: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm' }
  },
  // Street Talk's message board (S7-P10, |Q893): a topic, or a note on one (its Topic).
  board: {
    name: 'Board',
    header: ['Note ID', 'Topic', 'Account ID', 'Written', 'Text', 'Removed by', 'Removed', 'Reported by', 'Reported', 'Subject', 'Re'],
    widths: [80, 80, 90, 150, 420, 90, 150, 120, 150, 220, 80],
    formats: { 4: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm' }
  },
  forumReads: {
    name: 'Forum Reads',
    header: ['Account ID', 'Topic ID', 'Read'],
    widths: [90, 80, 150],
    formats: { 3: 'yyyy-mm-dd h:mm' }
  },
  // Quests (S5-P20, |C722): one row for each player's quest: when it
  // started, the steps ticked, when it finished, and the XP it gave.
  quests: {
    name: 'Quests',
    header: ['Account ID', 'Quest', 'Started', 'Steps', 'Finished', 'XP', 'Updated'],
    widths: [90, 140, 150, 110, 150, 60, 150],
    formats: { 3: 'yyyy-mm-dd h:mm', 4: '@', 5: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm' }
  },
  // Reviews of segments submitted to be public (S5-P19 B): every move, who
  // made it with their rank, the XP and the note.
  reviews: {
    name: 'Reviews',
    header: ['Time', 'Segment ID', 'By', 'Rank', 'Move', 'XP', 'Note'],
    widths: [150, 90, 200, 100, 160, 50, 420],
    formats: { 1: 'yyyy-mm-dd h:mm', 2: '@', 7: '@' }
  },
  // Ground off a plan a player asked to add to a public segment (S5-U17,
  // |M711): reviewed like a segment submitted to be public.
  // Achievements (S6-P6): what admins make, and the badges players earn.
  achievements: {
    name: 'Achievements',
    header: ['Achievement ID', 'Name', 'Badge', 'Counts', 'Number to reach', 'Minutes', 'XP', 'State', 'Made by', 'Made'],
    widths: [100, 180, 60, 200, 110, 70, 50, 70, 110, 150],
    formats: { 10: 'yyyy-mm-dd h:mm' }
  },
  badges: {
    name: 'Badges earned',
    header: ['Account ID', 'Achievement ID', 'Name', 'Badge', 'Earned', 'XP'],
    widths: [100, 100, 180, 60, 150, 50],
    formats: { 5: 'yyyy-mm-dd h:mm' }
  },
  // The Wiki (S6-P9): its live pages, and admins' drafts waiting on the Forum.
  wiki: {
    name: 'Wiki',
    header: ['Page ID', 'Title', 'Text', 'State', 'Edit of', 'By', 'Drafted', 'Forum topic', 'Live since', 'Section', 'Place'],
    widths: [70, 220, 520, 80, 70, 100, 150, 80, 150, 80, 60],
    formats: { 3: '@', 7: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm', 10: '@' }
  },
  // The Wiki's sections (S6-P9 round 2, |M898): each a heading on its first
  // screen, its pages in order; added or renamed by a Forum Decision (|Q692 (a)).
  wikiSections: {
    name: 'Wiki Sections',
    header: ['Section ID', 'Name', 'Place', 'State', 'Renames', 'By', 'Drafted', 'Forum topic', 'Live since'],
    widths: [80, 200, 60, 80, 80, 100, 150, 80, 150],
    formats: { 7: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm' }
  },
  // Challenges (S6-P8): what admins build, and what players send for them.
  challenges: {
    name: 'Challenges',
    header: ['Challenge ID', 'Name', 'Says', 'Why', 'Kind', 'Actions', 'Near a segment (m)', 'XP each', 'XP near a segment', 'Miles goal', 'Different segments',
      'XP per 0.01 mi', 'Finishing multiplier', 'From', 'To', 'Opens at level', 'State', 'Made by', 'Made', 'Skill', 'Goal (approved)', 'XP for each one', 'Quest'],
    widths: [90, 160, 320, 260, 80, 140, 80, 60, 80, 70, 80, 70, 80, 100, 100, 70, 70, 100, 150, 80, 80, 80, 80],
    formats: { 3: '@', 4: '@', 14: 'yyyy-mm-dd', 15: 'yyyy-mm-dd', 19: 'yyyy-mm-dd h:mm' }
  },
  // The Quest Drafting Bench (S6-P8, |M895): each Quest, its segments and its finishing bonus; its Challenges are in Challenges.
  // Bounties from businesses (S7-P11): each a sponsor's, approved by an admin; and who earned which.
  bounties: {
    name: 'Bounties',
    // A test (S7-P11, Jeremy in chat, Nov 22, (a)): Yes, set by an admin in Admin Mode.
    // Pounds and Miles (S7-P3): written once it's over, before its walks can move to the archive.
    header: ['Bounty ID', 'Account ID', 'Sponsor', 'Name', 'Segments', 'From', 'To', 'Players', 'Reward', 'Bonus XP', 'Donation', 'State', 'Made', 'Decided by', 'Decided', 'Note', 'A test', 'Pounds', 'Miles'],
    widths: [80, 90, 180, 200, 220, 100, 100, 70, 260, 70, 100, 80, 150, 100, 150, 260, 60, 80, 80],
    formats: { 5: '@', 6: 'yyyy-mm-dd', 7: 'yyyy-mm-dd', 13: 'yyyy-mm-dd h:mm', 15: 'yyyy-mm-dd h:mm' }
  },
  bountyEarned: {
    name: 'Bounty rewards',
    header: ['Bounty ID', 'Account ID', 'Earned', 'Bonus XP', 'Reward', 'Handed out', 'Handed out by'],
    widths: [80, 90, 150, 70, 260, 150, 100],
    formats: { 3: 'yyyy-mm-dd h:mm', 6: 'yyyy-mm-dd h:mm' }
  },
  questBench: {
    name: 'Quest Bench',
    // Opens after: the Quest a player finishes first (S7-P4 item 15, |Q848 (a)). Opened: when it was first opened to players.
    header: ['Quest ID', 'Name', 'Says', 'From', 'To', 'Segments', 'Finishing bonus (XP)', 'State', 'A test', 'Made by', 'Made', 'Opens after', 'Opened'],
    widths: [80, 180, 320, 100, 100, 220, 90, 70, 60, 100, 150, 90, 150],
    formats: { 3: '@', 4: 'yyyy-mm-dd', 5: 'yyyy-mm-dd', 6: '@', 11: 'yyyy-mm-dd h:mm', 13: 'yyyy-mm-dd h:mm' }
  },
  // Litter Class Skills built from the toolbox (S6-P8's rework, Jeremy's answers in chat, Nov 6).
  toolSkills: {
    name: 'Toolbox skills',
    // Round 3 (S7-P4 items 6 to 11): when it can be used, its choices, a photo by chance, its map pin, and Grab a location's whys.
    header: ['Skill ID', 'Name', 'Says', 'Why', 'What players send', 'Near a segment (m)', 'XP each', 'XP near a segment', 'Opens at level', 'State', 'Made by', 'Made',
      'Only while collecting', 'Only near a segment (m)', 'After a weighing', 'Litter type', 'Litter Index at least', 'Once per player (minutes)', 'Once at a spot (minutes)',
      'Choices', 'Photo by chance (%)', 'Map pin', 'A why for Grab a location', 'Grab a location'],
    widths: [80, 160, 320, 260, 140, 80, 60, 80, 70, 70, 100, 150, 80, 80, 110, 150, 80, 90, 90, 200, 80, 60, 150, 70],
    formats: { 3: '@', 4: '@', 12: 'yyyy-mm-dd h:mm' }
  },
  challengeItems: {
    name: 'Challenge items',
    // Count, Choice, an After photo, and the Walk it was sent on (S7-P4 items 7 and 9);
    // Grabbed: Yes when it was sent through Grab a location (S7-P4, Jeremy in chat, Nov 22).
    header: ['Item ID', 'Skill ID', 'Account ID', 'Sent', 'Latitude', 'Longitude', 'Accuracy (m)', 'Photo', 'Note', 'State', 'Near segment', 'XP', 'Count', 'Choice', 'After photo', 'Walk', 'Grabbed'],
    widths: [80, 90, 90, 150, 90, 90, 80, 260, 300, 80, 90, 50, 60, 120, 260, 80, 70],
    formats: { 4: 'yyyy-mm-dd h:mm', 8: '@', 9: '@', 15: '@' }
  },
  additions: {
    name: 'Segment additions',
    header: ['Addition ID', 'Segment ID', 'Asked by', 'Asked', 'Squares', 'Miles', 'Note', 'State'],
    widths: [90, 90, 90, 150, 420, 60, 300, 90],
    formats: { 1: '@', 2: '@', 4: 'yyyy-mm-dd h:mm', 5: '@', 7: '@' }
  },
  // Team mode (S6-P27): cleanups, their teams, who's in which and on which segment, and the day's check-ins.
  cleanups: {
    name: 'Cleanups',
    // S7-P14 round 2: the templates a team may pick, and the Need button for the cleanup (|Q1021 (a)).
    header: ['Cleanup ID', 'Name', 'Day', 'Starts', 'Ends', 'Segments', 'Teams register until', 'State', 'Made by', 'Made', 'Templates', 'Need button'],
    widths: [90, 200, 100, 70, 70, 220, 150, 70, 100, 150, 220, 90],
    formats: { 3: '@', 4: '@', 5: '@', 6: '@', 7: 'yyyy-mm-dd h:mm', 10: 'yyyy-mm-dd h:mm', 11: '@', 12: '@' }
  },
  cleanupTeams: {
    name: 'Cleanup teams',
    // S7-P14 round 2: the template its Team Leader picked, and its Need button on the day (|Q1021 (a)).
    // Finish (item 14): when, by whom, its pounds and person-hours, the summary sent to admins, and its Forum topic;
    // the review (item 15): To review, then Approved, by whom and when.
    header: ['Team ID', 'Cleanup ID', 'Name', 'Leaders', 'Registered by', 'Registered', 'Template', 'Need',
      'Finished', 'Finished by', 'Pounds', 'Person-hours', 'Summary', 'Review', 'Approved by', 'Approved', 'Forum topic'],
    widths: [80, 90, 180, 200, 100, 150, 120, 70, 150, 100, 70, 90, 360, 90, 100, 150, 90],
    formats: { 3: '@', 4: '@', 6: 'yyyy-mm-dd h:mm', 7: '@', 8: '@', 9: 'yyyy-mm-dd h:mm', 13: '@', 16: 'yyyy-mm-dd h:mm' }
  },
  cleanupPeople: {
    name: 'Cleanup people',
    // S7-P14 round 2 (items 7 to 9): each member's state on the day and its note, when they were last
    // seen in the app, where their hours stop if changed (and why), and anyone under 18 with them.
    // Its roles, the pickup and the Supply Mule (items 4, 13); the Supply Mule's miles, each typed or from odometer readings.
    header: ['Cleanup ID', 'Account ID', 'Team ID', 'Segment', 'Joined', 'State', 'State note', 'State at', 'Last seen', 'Hours to', 'Hours why', 'Under 18 with them', 'Role',
      'Miles to', 'Miles during', 'Miles back', 'Odometer readings'],
    widths: [90, 90, 80, 90, 150, 110, 220, 150, 150, 150, 220, 90, 140, 80, 80, 80, 220],
    formats: { 5: 'yyyy-mm-dd h:mm', 6: '@', 7: '@', 8: 'yyyy-mm-dd h:mm', 9: 'yyyy-mm-dd h:mm', 10: 'yyyy-mm-dd h:mm', 11: '@' }
  },
  cleanupCheckins: {
    name: 'Cleanup check-ins',
    // Where the phone was at check-in, if it said (S7-P14 round 2, item 15: a check-in far from its segment is flagged).
    header: ['Check-in ID', 'Cleanup ID', 'Team ID', 'Segment ID', 'Checked in by', 'In', 'Out', 'There', 'Pounds', 'Collection ID', 'Weighed with', 'Latitude', 'Longitude'],
    widths: [90, 90, 80, 90, 100, 150, 150, 220, 70, 100, 110, 90, 90],
    formats: { 6: 'yyyy-mm-dd h:mm', 7: 'yyyy-mm-dd h:mm', 8: '@' }
  },
  // A crew's weighings on a segment, as often as needed (S7-P14 items 1 and 2).
  cleanupWeighings: {
    name: 'Cleanup weighings',
    header: ['Weighing ID', 'Cleanup ID', 'Check-in ID', 'Team ID', 'Segment ID', 'By', 'At', 'Reading (lb)', 'New bags', 'Pounds'],
    widths: [90, 90, 90, 80, 90, 90, 150, 90, 80, 70],
    formats: { 7: 'yyyy-mm-dd h:mm' }
  },
  // Where a crew left its bags (S7-P14 item 4).
  cleanupBags: {
    name: 'Cleanup bags',
    // S7-P14 round 2 (items 10 to 12): its check-in, photos, the crew's note, a pile it was added to,
    // and whether it was picked up (by whom, when, its pounds) or not found (with a note).
    header: ['Bag ID', 'Cleanup ID', 'Team ID', 'Segment ID', 'By', 'At', 'Latitude', 'Longitude', 'Why', 'Check-in ID', 'Photos', 'Note', 'Added to', 'State', 'Picked up by', 'Picked up at', 'Pounds', 'State note'],
    widths: [80, 90, 80, 90, 90, 150, 90, 90, 200, 90, 220, 260, 80, 90, 90, 150, 70, 220],
    formats: { 6: 'yyyy-mm-dd h:mm', 11: '@', 12: '@', 16: 'yyyy-mm-dd h:mm', 18: '@' }
  },
  // What a crew asked for with its Need button (S7-P14 round 2, |Q1022 (a), |Q1023 (a)), and where it went:
  // a stop on the list of whoever goes round (the Supply Mule, or a floating Team Leader), else a Street Talk line to the leaders.
  cleanupNeeds: {
    name: 'Cleanup needs',
    header: ['Need ID', 'Cleanup ID', 'Team ID', 'Segment ID', 'By', 'At', 'What', 'Note', 'Latitude', 'Longitude', 'Sent to', 'Sent as', 'Done by', 'Done at'],
    widths: [80, 90, 80, 90, 90, 150, 200, 260, 90, 90, 160, 100, 90, 150],
    formats: { 6: 'yyyy-mm-dd h:mm', 7: '@', 8: '@', 11: '@', 14: 'yyyy-mm-dd h:mm' }
  },
  // Every account set up or changed, by whom, with what it was before.
  changes: {
    name: 'Changes',
    header: ['Time', 'Who', 'What', 'Item', 'Field', 'Before', 'After'],
    widths: [150, 200, 90, 200, 140, 260, 260],
    formats: { 1: 'yyyy-mm-dd h:mm:ss' }
  }
};

var SETTING_WAIVER_TITLE = 'Waiver title';
var SETTING_WAIVER_TEXT = 'Waiver text';
var SETTING_EMAILS_FROM = 'Emails from';
var SETTING_CHECKIN_SHEET = 'Check-in Sheet';
var SETTING_SIGNATURES_FOLDER = 'Signatures folder';
var SETTING_PUBLIC_URL = 'Public page URL';
var DEFAULT_PUBLIC_URL = 'https://a-cuita.github.io/habo319/litter/';
var DEFAULT_EMAILS_FROM = 'helpabrotherout.319@gmail.com';   // Q384 (a): codes and waiver copies
var DEFAULT_CHECKIN_SHEET = 'https://docs.google.com/spreadsheets/d/1aWB5Foa0fZ6qTAGdW8yU6SmKLHeiC7OabZv_zrKnNhY/edit';

// Actions the page can call, by name. Each handler gets the parsed request.
// Built on each request: the handlers live in files that load after this one.
function actions_() {
  return {
    health: health_,
    start: start_,
    handleFree: handleFree_,
    setUp: setUp_,
    signWaiver: signWaiver_,
    signInStart: signInStart_,
    signInCode: signInCode_,
    updateMe: updateMe_,
    signOut: signOut_,
    collectStart: collectStart_,
    collectStretch: collectStretch_,
    collectEnd: collectEnd_,
    collectFix: collectFix_,
    collectTrack: collectTrack_,
    collectCheckins: collectCheckins_,
    collectLoad: collectLoad_,
    collectDiscard: collectDiscard_,
    planSave: planSave_,
    planDelete: planDelete_,
    segmentPropose: segmentPropose_,
    measureAgain: measureAgain_,
    fieldOutline: fieldOutline_,
    settingsLoad: settingsLoad_,
    settingsSave: settingsSave_,
    reviewsLoad: reviewsLoad_,
    reviewMove: reviewMove_,
    additionAsk: additionAsk_,
    simShare: simShare_,
    questTick: questTick_,
    scroll: scroll_,   // the rolling history (S6-P3)
    gchatReport: gchatReport_,   // a gchat line reported to the admins (S6-P38)
    gchatRemove: gchatRemove_,   // an admin removes it
    tellReport: tellReport_,     // a tell reported by the player it was sent to (S7-P10)
    tellRemove: tellRemove_,     // an admin removes a reported one
    boardPost: boardPost_,       // a topic or note from Street Talk's drafting box (S7-P10, |Q920 (a))
    collectionsOlder: collectionsOlder_,   // Your collections' Show older walks, from the archive (S7-P3, |Q858 (b))
    archiveNow: archiveNow_,     // Move old walks now, a Head Builder's, in Settings (S7-P3 round 2, |Q960 (a))
    boardReport: boardReport_,   // a board topic or note reported (S7-P10)
    boardRemove: boardRemove_,   // an admin removes it
    questActive: questActive_,   // Make active, or Stop counting, in Your quests (S7-P4)
    sponsorAsk: sponsorAsk_,     // Ask for a Business/Organization account (S7-P11)
    sponsorLoad: sponsorLoad_,   // a sponsor's bounties, and the segments to pick from
    bountySave: bountySave_,     // Sponsor a bounty
    bountyRewards: bountyRewards_,   // Admin Mode: who earned which reward
    bountyHanded: bountyHanded_,
    bountyTest: bountyTest_,     // an admin marks a bounty a test, or not     // ...and handed out
    addLitterType: addLitterType_,
    mapLoad: mapLoad_,
    myCollections: myCollections_,
    segmentWalks: segmentWalks_,
    // The admins' forum, and players' reports (S5-P28).
    forumLoad: forumLoad_,
    forumTopic: forumTopic_,
    forumOpen: forumOpen_,
    forumReply: forumReply_,
    forumMove: forumMove_,
    forumVote: forumVote_,
    forumReview: forumReview_,
    forumUnread: forumUnread_,
    forumDigestSave: forumDigestSave_,
    reportSend: reportSend_,
    reportsMine: reportsMine_,   // Your reports, a player's (S7-P26)
    reportAdd: reportAdd_,   // adding to one of them (S7-P26, |Q1031 (a))
    adminWaiting: adminWaiting_,   // the Questmaster's greeting in Admin Mode (S7-P26)
    // Challenges (S6-P8).
    challengesLoad: challengesLoad_,
    // Litter Class Skills built from the toolbox (S6-P8's rework).
    toolSkillsLoad: toolSkillsLoad_,
    toolSkillSend: toolSkillSend_,
    toolSkillsAdmin: toolSkillsAdmin_,
    toolSkillSave: toolSkillSave_,
    toolSkillRetire: toolSkillRetire_,
    challengePhoto: challengePhoto_,
    toolSkillAfter: toolSkillAfter_,   // a before and after's after photo (S7-P4 item 7)
    challengesAdmin: challengesAdmin_,
    challengeSave: challengeSave_,
    challengeRetire: challengeRetire_,
    questSave: questSave_,     // the Quest Drafting Bench (S6-P8)
    // Team mode (S6-P27).
    cleanupsLoad: cleanupsLoad_,
    cleanupSave: cleanupSave_,
    cleanupRetire: cleanupRetire_,
    cleanupRegister: cleanupRegister_,
    cleanupJoin: cleanupJoin_,
    cleanupAssign: cleanupAssign_,
    cleanupCheckIn: cleanupCheckIn_,
    cleanupCheckOut: cleanupCheckOut_,
    cleanupPounds: cleanupPounds_,   // an admin fixes a team's pounds after the day (S6-P27)
    cleanupWeigh: cleanupWeigh_,   // a crew weighs on its segment (S7-P14)
    cleanupBag: cleanupBag_,   // where a crew left its bags (S7-P14)
    cleanupNeedSwitch: cleanupNeedSwitch_,   // a Team Leader turns the team's Need button on or off on the day (S7-P14 round 2)
    cleanupMember: cleanupMember_,   // a Team Leader's menu for a member, and their state on the day (S7-P14 round 2)
    cleanupLeave: cleanupLeave_,   // I'm leaving, on a member's own phone (S7-P14 round 2)
    cleanupPickup: cleanupPickup_,   // the pickup picks a pile up and weighs it (S7-P14 round 2)
    cleanupNotFound: cleanupNotFound_,   // a pile not found, with a note (S7-P14 round 2)
    cleanupPhoto: cleanupPhoto_,   // a pile's photo, for the cleanup's teams, its leaders and admins (S7-P14 round 2)
    cleanupNeed: cleanupNeed_,   // a crew's Need: a stop for whoever goes round, or a Street Talk line to its leaders (S7-P14 round 2)
    cleanupNeedDone: cleanupNeedDone_,   // a stop made: off the list (S7-P14 round 2)
    cleanupMiles: cleanupMiles_,   // the Supply Mule's miles, typed or from odometer readings (S7-P14 round 2, item 13)
    cleanupFinish: cleanupFinish_,   // a Team Leader closes the team's day and sends it to admins (S7-P14 round 2, item 14)
    cleanupApprove: cleanupApprove_,   // an admin approves a finished team's day (S7-P14 round 2, item 15)
    questState: questState_,
    // The Wiki (S6-P9).
    wikiLoad: wikiLoad_,
    wikiDraft: wikiDraft_,
    wikiSectionDraft: wikiSectionDraft_,
    // Streaks and achievements (S6-P6).
    achievementsLoad: achievementsLoad_,
    achievementsAdmin: achievementsAdmin_,
    achievementSave: achievementSave_,
    achievementRetire: achievementRetire_
  };
}

// The web app's own link opens the litter page (how it's tried on the dev
// link); ?health=1 runs the health check, which also sets up the Sheet.
function doGet(e) {
  if (e && e.parameter && e.parameter.allow) return allowPage_();
  if (e && e.parameter && e.parameter.health) return respond_(health_);
  ensureSchema_();
  return HtmlService.createHtmlOutputFromFile('Page')
    .setTitle('HABO litter page')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ success: false, error: 'Request body must be JSON' });
  }
  return json_(dispatch_(req));
}

// The same actions for the page when it's served here, through
// google.script.run, which hands back a string.
function api(body) {
  var req;
  try {
    req = JSON.parse(String(body || ''));
  } catch (err) {
    return JSON.stringify({ success: false, error: 'Request body must be JSON' });
  }
  return JSON.stringify(dispatch_(req));
}

function dispatch_(req) {
  var action = req && req.action;
  var actions = actions_();
  if (!Object.prototype.hasOwnProperty.call(actions, action)) return { success: false, error: 'Unknown action: ' + action };
  forgetReads_();
  try {
    return { success: true, data: actions[action](req) };
  } catch (err) {
    console.error(err);
    return { success: false, error: err.message || String(err), code: err.code || '' };
  } finally {
    forgetReads_();
  }
}

// Each tab read once per request (S6-P1). A tab's rows are kept once read,
// for the rest of the request, so the main page reads the Sheet about a
// dozen times, not 185. Anything written forgets them all: a write happens
// under the lock (withLock_), which forgets what was kept going in and
// coming out, and reads under the lock always go to the Sheet. So a read
// never misses a write.
var readMemo_ = {};
function forgetReads_() { readMemo_ = {}; }

// What's worked out from every walk, like each segment's rate and whether
// it's due (S6-P1, item 3), kept for 10 minutes between requests, and
// worked out again at once whenever anything is written through the app (a
// walk saved, a review, a setting) or a setting changes in the Sheet. A
// change typed straight into another tab of the Sheet shows within 10
// minutes. Under the lock it's always worked out fresh.
var KEPT_MINUTES = 10, KEPT_PART = 90000;
function dataVersion_(fresh) {
  var cache = CacheService.getScriptCache(), v = fresh ? null : cache.get('data-version');
  if (!v) { v = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); cache.put('data-version', v, 21600); }
  return v;
}
function settingsStamp_() {
  getSetting_('');
  var text = JSON.stringify(settingsMemo_ || []), h = 5381;
  for (var i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
// `name`: what it is, with whose world if it's someone's. Gives back what
// `fn` gives, as plain data (as the page gets it).
function kept_(name, fn) {
  if (lockDepth_ > 0) return JSON.parse(JSON.stringify(fn()));
  var cache = CacheService.getScriptCache();
  // Each 10 minutes on the clock is its own, so what depends on the time (a
  // segment's days left) is never more than 10 minutes old.
  var key = 'kept:' + name + ':' + dataVersion_() + ':' + settingsStamp_() + ':' + Math.floor(Date.now() / (KEPT_MINUTES * 60000));
  var head = cache.get(key);
  if (head) {
    var parts = [];
    for (var i = 0; i < Number(head); i++) { var part = cache.get(key + ':' + i); if (part == null) { parts = null; break; } parts.push(part); }
    if (parts) return JSON.parse(parts.join(''));
  }
  var text = JSON.stringify(fn()), n = Math.ceil(text.length / KEPT_PART) || 1;
  try {
    for (var j = 0; j < n; j++) cache.put(key + ':' + j, text.slice(j * KEPT_PART, (j + 1) * KEPT_PART), KEPT_MINUTES * 60);
    cache.put(key, String(n), KEPT_MINUTES * 60);
  } catch (e) { console.warn('Not kept: ' + name + ': ' + e.message); }
  return JSON.parse(text);
}

// A tab's values below its header, as the Sheet has them: kept for the
// request when read outside the lock. Callers get their own copy of each row.
// `idCol`: the column whose last filled row ends the tab (1, the id, unless
// given); `shown`: the values as the Sheet shows them, as text.
function tabValues_(tab, idCol, shown) {
  var keep = lockDepth_ === 0, key = tab.name + (shown ? ' (shown)' : '');
  var values = keep ? readMemo_[key] : null;
  if (!values) {
    var sheet = getDb_().getSheetByName(tab.name);
    var last = lastRowWith_(sheet, idCol || 1);
    var range = last < 2 ? null : sheet.getRange(2, 1, last - 1, tab.header.length);
    values = !range ? [] : shown ? range.getDisplayValues() : range.getValues();
    if (keep) readMemo_[key] = values;
  }
  return values.map(function (row) { return row.slice(); });
}

// The owner's one press (S6-P16): the dev link opened with ?allow=1. Google
// asks the owner to allow what the code needs first, timers included; then
// this says whether timers are allowed, and touches nothing in the Sheet, so
// the live version keeps running on the Sheet as it is until the Deploy.
// The web app doesn't ask on its own, so the page asks Google for the link
// that does: Allow opens Google's own permission screen.
function allowPage_() {
  var url = '';
  try {
    var info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    if (info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED) url = info.getAuthorizationUrl() || '';
  } catch (err) { url = ''; }
  var ok = !url;
  if (ok) { try { ScriptApp.getProjectTriggers(); } catch (err) { ok = false; } }
  var style = '<style>body{font:18px/1.45 sans-serif;margin:24px;max-width:560px}a.allow{display:inline-block;margin:12px 0;padding:14px 28px;background:#15803d;color:#fff;border-radius:10px;font-weight:700;text-decoration:none}</style>';
  var body = ok ? '<p>Allowed. The litter app can make its own timer for the email digest now. Nothing else changed; you can close this page.</p>'
    : url ? '<p>Not allowed yet. Press Allow: Google\'s own screen opens in a new tab. Choose your account and press Allow there (if it says Google hasn\'t verified the app, press Advanced, then the "Go to" link). Then open this link again: it says "Allowed."</p>'
      + '<a class="allow" target="_blank" rel="noopener" href="' + url.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">Allow</a>'
    : '<p>Not allowed yet, and Google gave no link to allow it from here. Tell Claude what this page says.</p>';
  return HtmlService.createHtmlOutput(style + body).setTitle('HABO litter: allow');
}

function health_() {
  ensureSchema_(true);
  return { service: SERVICE_NAME, storage: 'connected', time: new Date().toISOString() };
}

/* ── Sheet ── */

// The Sheet this script is bound to.
function getDb_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Script is not bound to a spreadsheet');
  return ss;
}

// Brings the Sheet up to date: creates missing tabs and columns, adds
// missing settings (with defaults that can be changed by hand), and keeps
// the Sheet's time zone matched to the script's. Every entry point calls
// this first; a passing check is remembered for ten minutes.
function ensureSchema_(force) {
  settingsMemo_ = null;
  var cache = CacheService.getScriptCache();
  var cacheKey = 'schema-ok:' + schemaFingerprint_();
  if (!force && cache.get(cacheKey)) return;
  var ss = getDb_();
  var tabsMissing = Object.keys(TABS).some(function (k) { return !ss.getSheetByName(TABS[k].name); });
  var colsMissing = !tabsMissing && Object.keys(TABS).some(function (k) {
    var sheet = ss.getSheetByName(TABS[k].name);
    return TABS[k].byName ? missingByName_(sheet, TABS[k]).length > 0 : sheet.getLastColumn() < TABS[k].header.length;
  });
  var tzWrong = ss.getSpreadsheetTimeZone() !== Session.getScriptTimeZone();
  // The once-only changes, until each is marked done.
  var props = PropertiesService.getScriptProperties();
  var onceLeft = !props.getProperty('READINGS_REWORKED') || !props.getProperty('GRID_HALVED') || !props.getProperty('GRID_10M') || !props.getProperty('GRID_10M_TRACK') || !props.getProperty('SIMULATIONS_TAB') || !props.getProperty('QUESTS_TAB') || !props.getProperty('LEVELS_SEEDED') || !props.getProperty('CLASS_SKILLS_SEEDED') || !props.getProperty('RATES_24H') || !props.getProperty('FIELDS_AREA') || !props.getProperty('CHALLENGES_SEEDED') || !props.getProperty('WIKI_SEEDED') || !props.getProperty('WIKI_SECTIONS_SEEDED') || !props.getProperty('ACHIEVEMENTS_SEEDED') || !props.getProperty('SKILLS_SPLIT') || !props.getProperty('MILES_ONE_RULE') || (SQUARES_PACK_ON && !props.getProperty('SQUARES_PACKED')) || !props.getProperty('WIKI_CONFIDENCE') || !props.getProperty('WIKI_NO_RATE') || !props.getProperty('COLD_FOLDER_MADE') || !props.getProperty('XP_TABS_MOVED') || !props.getProperty('QUESTS_TAKEN_FROM') || !props.getProperty('GRAB_SEEDED') || !props.getProperty('ARCHIVE_TIMER') || String(props.getProperty('ARCHIVE_TIMER')).indexOf('later') === 0;
  if (!tabsMissing && !colsMissing && !tzWrong && !onceLeft && !missingSettings_(ss).length) {
    cache.put(cacheKey, '1', 600);
    return;
  }
  withLock_(function () {
    if (ss.getSpreadsheetTimeZone() !== Session.getScriptTimeZone()) ss.setSpreadsheetTimeZone(Session.getScriptTimeZone());
    Object.keys(TABS).forEach(function (k) { ensureTab_(ss, TABS[k]); });
    Object.keys(TABS).forEach(function (k) { ensureColumns_(ss, TABS[k]); });
    // MoCiSN's 15 litter types, the first time (Q346).
    var types = ss.getSheetByName(TABS.types.name);
    if (types.getLastRow() < 2) {
      types.getRange(2, 1, SEED_LITTER_TYPES.length, 4).setValues(SEED_LITTER_TYPES.map(function (t) { return [t, '', TYPE_SHARED, '']; }));
    }
    // The sources so far, the first time (S5-P3, Q520).
    var src = ss.getSheetByName(TABS.sources.name);
    if (src.getLastRow() < 2) src.getRange(2, 1, SEED_SOURCES.length, 6).setValues(SEED_SOURCES);
    // A new bound Sheet starts with an empty "Sheet1".
    var first = ss.getSheetByName('Sheet1');
    if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
    renameAdminSettings_(ss);
    var missing = missingSettings_(ss);
    if (missing.length) {
      var sheet = ss.getSheetByName(TABS.settings.name);
      var row = sheet.getLastRow() + 1;
      sheet.getRange(row, 2, missing.length, 1).setNumberFormat('@').setWrap(true);
      sheet.getRange(row, 1, missing.length, 2).setValues(missing);
    }
    settingsMemo_ = null;
    rereadOnce_(ss);
    regridOnce_(ss, 'GRID_HALVED', 2, LitterGeo.MILE_M / 20);
    // 10 m squares (S5-P1, Q516): each square kept so far becomes its 64.
    regridOnce_(ss, 'GRID_10M', 8, LitterGeo.MILE_M / 160);
    trackOnlyOnce_(ss);
    simulationsOnce_();
    questsOnce_();
    levelsOnce_();
    classSkillsOnce_();
    ratesRuleOnce_();
    fieldsAreaOnce_();
    milesOneRuleOnce_();
    challengesOnce_();
    toolSkillsOnce_();
    questBenchOnce_();
    wikiOnce_();
    wikiSectionsOnce_();
    wikiConfidenceOnce_();   // Temporal confidence's page (S6-P34, |C963)
    wikiNoRateOnce_();   // why a walk gives no rate (S6-P34, |Q782)
    wikiS7P20Once_();   // Getting started, Collecting, and five pages rewritten (S7-P20)
    coldFolderOnce_();   // the cold storage folder, made now (S6-P50, |C1022)
    achievementsOnce_();
    squaresPackOnce_();   // last: after the regrids, which read squares as they were (S6-P1)
    xpTabsOnce_();   // each player's XP tab, moved in once, after everything else (S7-P1, item 8)
    questsTakenOnce_();   // from now, Quests count once taken on and active (S7-P4)
    grabOnce_();   // Grab a location, and its first whys (S7-P4 items 10, 11)
    archiveTimerOnce_();   // the archive's nightly timer (S7-P3)
    fillSettingNotes_(ss);
  });
  cache.put(cacheKey, '1', 600);
}

// Once (S3-P27, Q421): every stretch's reading worked out again with the
// Litter Index's new math, so the map uses one math.
function rereadOnce_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('READINGS_REWORKED')) return;
  var sheet = ss.getSheetByName(TABS.stretches.name);
  var last = sheet.getLastRow();
  if (last >= 2) {
    var rows = sheet.getRange(2, 1, last - 1, TABS.stretches.header.length).getValues();
    var out = rows.map(function (v) {
      var lbs = v[STRETCH_COL.pounds - 1];
      if (!String(v[0]).trim() || v[STRETCH_COL.discarded - 1] === 'Yes' || lbs === '' || lbs == null) return [v[STRETCH_COL.cpue - 1], v[STRETCH_COL.index - 1]];
      var rd = LitterGeo.reading(Number(lbs), ((Number(v[STRETCH_COL.streetMi - 1]) || 0) + (Number(v[STRETCH_COL.offMi - 1]) || 0)) * LitterGeo.MILE_M, Number(v[STRETCH_COL.activeMin - 1]) || 0);
      return [rd.cpue == null ? '' : round_(rd.cpue, 3), rd.index == null ? '' : round_(rd.index, 3)];
    });
    sheet.getRange(2, STRETCH_COL.cpue, out.length, 2).setValues(out);
  }
  props.setProperty('READINGS_REWORKED', new Date().toISOString());
}

// Once (S5, Oct 29): the cells halved, from a tenth of a mile to a
// twentieth. Every cell kept so far becomes the four that make it up, where
// it's a plan's cells or a weighing's (only those its walk's saved GPX track
// passed through, when it has one); where it's one place (a start, an end,
// a turnaround, a litter pulse, a break), the first of the four. Readings
// stay as they were.
// The same again for 10 m squares (S5-P1, Q516): each square becomes its
// 8 x 8, by the same rules; a place becomes the one in its middle.
// `factor` is how many new squares fit along an old one's side, and `cellM`
// the new squares' size, in meters.
function regridOnce_(ss, prop, factor, cellM) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(prop)) return;
  var isCell = function (x) { return /^-?\d+_-?\d+$/.test(x); };
  var rc = function (x) { var m = /^(-?\d+)_(-?\d+)$/.exec(x); return [Number(m[1]) * factor, Number(m[2]) * factor]; };
  var four = function (x) {
    var p = rc(x), out = [];
    for (var i = 0; i < factor; i++) for (var j = 0; j < factor; j++) out.push((p[0] + i) + '_' + (p[1] + j));
    return out;
  };
  var mid = factor > 2 ? factor / 2 : 0;
  var one = function (x) { var p = rc(x); return (p[0] + mid) + '_' + (p[1] + mid); };
  var at = function (q) { var p = LitterGeo.xy(q[0], q[1]); return Math.floor(p.y / cellM) + '_' + Math.floor(p.x / cellM); };
  // Where each collection's saved GPX track went, in the new cells (Jeremy,
  // Oct 29): a weighing's old cell becomes only the new cells in it that its
  // walk's track passed through, or all four when the track passed none.
  var walked = {};
  var cs = ss.getSheetByName(TABS.collections.name), cLast = cs.getLastRow();
  if (cLast >= 2) cs.getRange(2, 1, cLast - 1, COLLECTION_COL.track).getValues().forEach(function (r) {
    var pts = parseTrack_(r[COLLECTION_COL.track - 1]);
    if (pts.length < 2) return;
    var seen = {};
    // Every point, and points every quarter square between them.
    pts.forEach(function (q, k) {
      seen[at(q)] = true;
      if (!k) return;
      var a = pts[k - 1], n = Math.ceil(LitterGeo.dist(LitterGeo.xy(a[0], a[1]), LitterGeo.xy(q[0], q[1])) / (cellM / 4));
      for (var t = 1; t < n; t++) seen[at([a[0] + (q[0] - a[0]) * t / n, a[1] + (q[1] - a[1]) * t / n])] = true;
    });
    walked[r[0]] = seen;
  });
  var some = function (x, seen) {
    var all = four(x), hit = seen ? all.filter(function (y) { return seen[y]; }) : [];
    return hit.length ? hit : all;
  };
  // A list of cells, kept apart by spaces, and by " / " between a plan's stretches.
  var area = function (v, seen) {
    return String(v || '').split(/(\s*\/\s*)/).map(function (part) {
      if (/\//.test(part)) return part;
      return part.split(/\s+/).filter(String).map(function (x) { return isCell(x) ? some(x, seen).join(' ') : x; }).join(' ');
    }).join('');
  };
  var points = function (v) {
    return String(v || '').split(/(\s*\/\s*)/).map(function (part) {
      if (/\//.test(part)) return part;
      return part.split(/\s+/).filter(String).map(function (x) { return isCell(x) ? one(x) : x; }).join(' ');
    }).join('');
  };
  var redo = function (tab, cols) {
    var sheet = ss.getSheetByName(tab.name);
    var last = sheet.getLastRow();
    if (last < 2) return;
    Object.keys(cols).forEach(function (col) {
      var range = sheet.getRange(2, Number(col), last - 1, 1);
      range.setValues(range.getValues().map(function (r) { return [String(r[0]).trim() ? cols[col](r[0]) : r[0]]; }));
    });
  };
  // A weighing's cells, by its collection's track.
  var sh = ss.getSheetByName(TABS.stretches.name), sLast = sh.getLastRow();
  if (sLast >= 2) {
    var of = sh.getRange(2, STRETCH_COL.collection, sLast - 1, 1).getValues();
    var cellsRange = sh.getRange(2, STRETCH_COL.cells, sLast - 1, 1);
    cellsRange.setValues(cellsRange.getValues().map(function (r, k) { return [String(r[0]).trim() ? area(r[0], walked[of[k][0]]) : r[0]]; }));
  }
  var sc = {}, cc = {}, pc = {};
  sc[STRETCH_COL.turns] = points; sc[STRETCH_COL.pulseCell] = points; sc[STRETCH_COL.breakWhere] = points;
  cc[COLLECTION_COL.startCell] = points; cc[COLLECTION_COL.endCell] = points;
  pc[PLAN_COL.cells] = area; pc[PLAN_COL.turns] = points;
  redo(TABS.stretches, sc);
  redo(TABS.collections, cc);
  redo(TABS.plans, pc);
  props.setProperty(prop, new Date().toISOString());
}

var SEED_SOURCES = [
  ['Hoyle, S.D., and others (2024). Catch per unit effort modelling for stock assessment: a summary of good practices. Fisheries Research.', '',
    'What catch per unit effort is, and how it is standardized', 'The Litter Index is a catch per unit effort; good practice is one measure of effort, which is why using both miles and hours was questioned.', '2026-10-30', 'S5-P3'],
  ['Marine Conservation Society (UK). Beachwatch beach litter surveys.', '',
    'Volunteers record effort (people, time, distance) with their counts', 'Volunteer litter counts are corrected for effort, as the Litter Index does.', '2026-10-30', 'S5-P3'],
  ['Cowger, W., and others (2022). Litter origins, accumulation rates, and hierarchical composition on urban roadsides of the Inland Empire, California. Environmental Research Letters 17(1).', '',
    'Accumulation rate from cleaning the same roadside stretches again and again', 'The accumulation rate (pounds per mile per day on a stretch cleaned again) is measured the same way.', '2026-10-30', 'S5-P3'],
  ['Virginia Transportation Research Council. Roadside litter surveys at fixed sites.', '',
    'Repeated pickups at fixed sites; the first repeat carries what the first cleanup missed', 'Why the first repeat runs high, and why the median of recent rates is shown.', '2026-10-30', 'S5-P3'],
  ['NOAA Marine Debris Program (2021). Marine Debris Monitoring and Assessment Project Shoreline Survey Guide (NOAA Technical Memorandum NOS OR&R 56).', 'https://marinedebris.noaa.gov/protocol/noaa-marine-debris-monitoring-and-assessment-project-shoreline-survey-guide',
    'Accumulation surveys clear the same shoreline site (100 m or longer) each visit and count per area', 'Fields: what is searched is counted as an area, the squares the track passes through.', '2026-10-30', 'S5-P3'],
  ['Buckland, S.T., and others (2001). Introduction to Distance Sampling. Oxford University Press.', 'https://academic.oup.com/book/53746',
    'Strip transects: everything within a set distance either side of a walked line', 'A walker\'s range of attention; with 10 m squares, the squares along the track are the strip searched.', '2026-10-30', 'S5-P1, S5-P3']
];

// A walk with a saved GPX track keeps only the squares its track passed
// through (S5-P1, C602, Jeremy's agree, Oct 30): an old square the track
// never touched had become all 64 small ones. A weighing the track missed
// entirely keeps its squares as they are. Once.
function trackOnlyOnce_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('GRID_10M_TRACK')) return;
  var walked = {};
  var cs = ss.getSheetByName(TABS.collections.name), cLast = cs.getLastRow();
  if (cLast >= 2) cs.getRange(2, 1, cLast - 1, COLLECTION_COL.track).getValues().forEach(function (r) {
    var pts = parseTrack_(r[COLLECTION_COL.track - 1]);
    if (pts.length < 2) return;
    var seen = {};
    pts.forEach(function (q, k) {
      seen[LitterGeo.cellAt(q[0], q[1])] = true;
      if (!k) return;
      var a = pts[k - 1], n = Math.ceil(LitterGeo.dist(LitterGeo.xy(a[0], a[1]), LitterGeo.xy(q[0], q[1])) / (LitterGeo.CELL_M / 4));
      for (var t = 1; t < n; t++) seen[LitterGeo.cellAt(a[0] + (q[0] - a[0]) * t / n, a[1] + (q[1] - a[1]) * t / n)] = true;
    });
    walked[r[0]] = seen;
  });
  var sh = ss.getSheetByName(TABS.stretches.name), sLast = sh.getLastRow();
  if (sLast >= 2) {
    var of = sh.getRange(2, STRETCH_COL.collection, sLast - 1, 1).getValues();
    var range = sh.getRange(2, STRETCH_COL.cells, sLast - 1, 1);
    range.setValues(range.getValues().map(function (r, k) {
      var seen = walked[of[k][0]];
      if (!seen || !String(r[0]).trim()) return [r[0]];
      var all = String(r[0]).split(/\s+/).filter(String), hit = all.filter(function (x) { return seen[x]; });
      return [hit.length ? hit.join(' ') : r[0]];
    }));
  }
  props.setProperty('GRID_10M_TRACK', new Date().toISOString());
}

// Changes whenever a tab's layout or the list of settings changes, so a new
// version of the code always re-checks the Sheet.
function schemaFingerprint_() {
  var layout = Object.keys(TABS).map(function (k) { return TABS[k].name + ':' + TABS[k].header.length; });
  return fingerprint_(layout.join('|') + '|' + missingSettings_(null).length);
}

// Settings rows that don't exist yet, as [name, default value]. With no
// spreadsheet, every setting.
function missingSettings_(ss) {
  var sheet = ss && ss.getSheetByName(TABS.settings.name);
  var have = sheet ? sheet.getDataRange().getDisplayValues().map(function (r) { return r[0].trim(); }) : [];
  return [
    [SETTING_WAIVER_TITLE, SEED_WAIVER_TITLE],
    [SETTING_WAIVER_TEXT, SEED_WAIVER_TEXT],
    [SETTING_EMAILS_FROM, DEFAULT_EMAILS_FROM],
    [SETTING_CHECKIN_SHEET, DEFAULT_CHECKIN_SHEET],
    [SETTING_SIGNATURES_FOLDER, ''],
    [SETTING_CHALLENGE_PHOTOS, ''],
    [SETTING_PUBLIC_URL, DEFAULT_PUBLIC_URL],
    [SETTING_DIGEST_HOUR, '7'],
    [SETTING_RH_START, 'On'],
    [SETTING_RH_END, 'On'],
    [SETTING_RH_LEVEL, 'On'],
    [SETTING_RH_BADGE, 'On'],
    [SETTING_GCHAT, 'On'],
    [SETTING_TELL, 'On'],
    [SETTING_BOARD, 'On'],
    [SETTING_RH_QUEST, 'On'],
    [SETTING_QM_NAME, QM_DEFAULT],
    [SETTING_RH_EVERY, '15'],
    [SETTING_GCHAT_COLD, '2000'],
    [SETTING_GCHAT_MAX, '1000'],
    [SETTING_COLD_FOLDER, ''],
    [SETTING_SHARE_LAYOUT, 'Full'],
    [SETTING_SHARE_SHOWS, 'Litter Index'],
    [SETTING_APP_NAME, DEFAULT_APP_NAME],
    [SETTING_GEAR_WHERE, DEFAULT_GEAR_WHERE],
    [SETTING_WAIVER_RENEW, '2'],
    [SETTING_HEAVY_LB, '50'],
    [SETTING_DIFF_MARK, '0.5'],
    [SETTING_DIFF_SLIGHT, '1.5'],
    [SETTING_SUNSET_WARN, '60'],
    [SETTING_NO_START, '15'],
    [SETTING_AUTO_END, '12'],
    [SETTING_EDIT_HOURS, '48'],
    [SETTING_KEEP_DAYS, '90'],
    [SETTING_COLOUR_0, MOCISN_COLOURS[0]],
    [SETTING_COLOUR_5, MOCISN_COLOURS[1]],
    [SETTING_COLOUR_10, MOCISN_COLOURS[2]],
    [SETTING_PAUSED_COLOUR, DEFAULT_PAUSED_COLOUR],
    [SETTING_PLAN_COLOUR, DEFAULT_PLAN_COLOUR],
    [SETTING_BREAK_AFTER, '10'],
    [SETTING_PLAN_XP, '1'],
    [SETTING_RATING_XP_1, '3'],
    [SETTING_RATING_XP_2, '2'],
    [SETTING_RATING_XP_3, '1'],
    [SETTING_RATING_BONUS, '5'],
    [SETTING_TYPES_XP, '1'],
    [SETTING_TIME_PEAK, '2'],
    [SETTING_MAP_FADE, '30'],
    [SETTING_TIME_ENDS, '4'],
    [SETTING_BOUNTY_XP_MIN, '5'],
    [SETTING_BOUNTY_XP_MAX, '50'],
    [SETTING_ALONE_DAYS, '14'],
    [SETTING_ALONE_MULT, '1.5'],
    [SETTING_QUEST_STEP_XP, '1'],
    [SETTING_QUEST_DONE_XP, '5'],
    [SETTING_REVIEW_XP, '15'],
    [SETTING_START_SAYINGS, ''],
    [SETTING_CLEANUP_NEEDS, CLEANUP_NEEDS_SEED.join('\n')]
  ].concat(CLEANUP_TEMPLATES.map(function (t) { return [needsOfferedSetting_(t), CLEANUP_NEEDS_SEED.join(', ')]; }), DARK_SETTINGS.map(function (d) { return [d[1], d[2]]; }), SEGMENT_SETTINGS,
    SHARE_PARTS.map(function (p) { return [p[1], 'As the layout']; })).filter(function (s) { return have.indexOf(s[0]) === -1; });
}

function ensureTab_(ss, tab) {
  if (ss.getSheetByName(tab.name)) return;
  var sheet = ss.insertSheet(tab.name);
  sheet.getRange(1, 1, 1, tab.header.length).setValues([tab.header]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  tab.widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
  Object.keys(tab.formats || {}).forEach(function (col) {
    sheet.getRange(2, Number(col), sheet.getMaxRows() - 1, 1).setNumberFormat(tab.formats[col]);
  });
}

// The headings a tab found by name is missing (S7-P1), with their widths and formats.
function missingByName_(sheet, tab) {
  var last = sheet.getLastColumn();
  var have = last ? sheet.getRange(1, 1, 1, last).getDisplayValues()[0].map(function (h) { return String(h).trim(); }) : [];
  return tab.header.map(function (h, i) { return { name: h, width: tab.widths[i], format: (tab.formats || {})[i + 1] }; })
    .filter(function (h) { return have.indexOf(h.name) === -1; });
}

// Adds columns added to a tab's layout after the tab was made, at the end.
// A tab found by name gets any heading it's missing, wherever its others are.
function ensureColumns_(ss, tab) {
  var sheet = ss.getSheetByName(tab.name);
  if (tab.byName) {
    var miss = missingByName_(sheet, tab), at = sheet.getLastColumn();
    if (!miss.length) return;
    sheet.getRange(1, at + 1, 1, miss.length).setValues([miss.map(function (h) { return h.name; })]).setFontWeight('bold');
    miss.forEach(function (h, i) {
      sheet.setColumnWidth(at + 1 + i, h.width);
      if (h.format) sheet.getRange(2, at + 1 + i, sheet.getMaxRows() - 1, 1).setNumberFormat(h.format);
    });
    return;
  }
  var have = sheet.getLastColumn();
  if (have >= tab.header.length) return;
  var extra = tab.header.slice(have);
  sheet.getRange(1, have + 1, 1, extra.length).setValues([extra]).setFontWeight('bold');
  for (var col = have + 1; col <= tab.header.length; col++) sheet.setColumnWidth(col, tab.widths[col - 1]);
}

// The Settings tab, read once per request (ensureSchema_ starts each request fresh).
var settingsMemo_ = null;

function getSetting_(name) {
  if (!settingsMemo_) settingsMemo_ = getDb_().getSheetByName(TABS.settings.name).getDataRange().getDisplayValues();
  for (var i = 1; i < settingsMemo_.length; i++) {
    if (settingsMemo_[i][0].trim() === name) return settingsMemo_[i][1];
  }
  return '';
}

function setSetting_(name, value) {
  var sheet = getDb_().getSheetByName(TABS.settings.name);
  var names = sheet.getDataRange().getDisplayValues().map(function (r) { return r[0].trim(); });
  var row = names.indexOf(name) + 1 || sheet.getLastRow() + 1;
  sheet.getRange(row, 1, 1, 2).setValues([[name, value]]);
  settingsMemo_ = null;
}

// The last row with something in column `col`.
function lastRowWith_(sheet, col) {
  var last = sheet.getLastRow();
  if (last < 2) return last;
  var vals = sheet.getRange(1, col, last, 1).getDisplayValues();
  for (var i = vals.length - 1; i >= 0; i--) if (String(vals[i][0]).trim()) return i + 1;
  return 1;
}

// The next id after the highest in `ids`, like A001, A002.
function nextId_(prefix, ids) {
  var n = ids.reduce(function (m, id) {
    var k = Number(String(id).slice(prefix.length));
    return String(id).indexOf(prefix) === 0 && k > m ? k : m;
  }, 0);
  return prefix + ('00' + (n + 1)).slice(-3);
}

function logChange_(who, what, item, field, before, after) {
  var sheet = getDb_().getSheetByName(TABS.changes.name);
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, 7).setValues([[new Date(), safeCell_(who), what, safeCell_(item), field,
    safeCell_(String(before == null ? '' : before)), safeCell_(String(after == null ? '' : after))]]);
}

/* ── Helpers ── */

// Wrong codes lock out after 5 tries within 15 minutes, which makes guessing
// a 6-digit code impractical.
var MAX_CODE_FAILURES = 5;

function requireNotLocked_(scope) {
  var fails = Number(CacheService.getScriptCache().get('code-fails:' + scope) || 0);
  if (fails >= MAX_CODE_FAILURES) throw new Error('Too many wrong codes. Try again in 15 minutes.');
}

// Counts a wrong try against `scope`, then throws `message`.
function noteWrongCode_(scope, message) {
  var cache = CacheService.getScriptCache();
  var key = 'code-fails:' + scope;
  cache.put(key, String(Number(cache.get(key) || 0) + 1), 15 * 60);
  throw new Error(message);
}

// Runs fn while holding the script lock. Safe to nest. `quiet`: what fn
// writes touches nothing kept_ keeps (the Forum), so that stays kept.
var lockDepth_ = 0;
function withLock_(fn, quiet) {
  if (lockDepth_ > 0) return fn();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  forgetReads_();
  lockDepth_++;
  try {
    return fn();
  } finally {
    lockDepth_--;
    forgetReads_();
    if (!quiet) dataVersion_(true);   // what's kept from before is worked out again (S6-P1)
    // What was written reaches the Sheet before the next one in line reads
    // it, so two loads at once can't both add the same missing rows (Oct 24,
    // |C514: the five XP settings were added twice).
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
}

function clean_(value, maxLength) {
  return String(value == null ? '' : value).trim().slice(0, maxLength);
}

// Keeps submitted text from being read as a formula when written to the Sheet.
function safeCell_(value) {
  return typeof value === 'string' && /^[=+\-@]/.test(value) ? "'" + value : value;
}

// A short fingerprint of a text, so a signature is tied to the exact words
// shown (the same as the check-in's).
function fingerprint_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.slice(0, 6).map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// The whole SHA-256 of a text, as hex: how a sign-in's secret is kept.
function digestHex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// An error the page can tell apart, like a sign-in that's no longer good.
function coded_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

function respond_(fn) {
  try {
    return json_({ success: true, data: fn() });
  } catch (err) {
    console.error(err);
    return json_({ success: false, error: err.message || String(err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
