import { pgTable, text, integer, real, timestamp, primaryKey, index, boolean } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name'),
  username: text('username'),
  email: text('email'),
  bio: text('bio'),
  avatarUrl: text('avatar_url'),
  tasteDna: text('taste_dna'),
  password: text('password'),
  isPublic: boolean('is_public').notNull().default(false)
}, (table) => ({
  nameIdx: index('users_name_idx').on(table.name)
}));

export const movies = pgTable('movies', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  year: integer('year'),
  genre: text('genre'),
  duration: text('duration'),
  synopsis: text('synopsis'),
  posterUrl: text('poster_url'),
  rating: real('rating'),
  imdbId: text('imdb_id'),
  trailerKey: text('trailer_key'),
  mediaType: text('media_type').notNull().default('movie')
}, (table) => ({
  mediaTypeIdx: index('movies_media_type_idx').on(table.mediaType)
}));

export const swipes = pgTable('swipes', {
  userId: text('user_id').notNull().references(() => users.id),
  movieId: text('movie_id').notNull().references(() => movies.id),
  action: text('action'),
  sentiment: text('sentiment'),
  timestamp: timestamp('timestamp').defaultNow()
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.movieId] }),
  userIdIdx: index('swipes_user_id_idx').on(table.userId),
  userActionIdx: index('swipes_user_action_idx').on(table.userId, table.action),
  userTimestampIdx: index('swipes_user_timestamp_idx').on(table.userId, table.timestamp),
  userActionTimestampIdx: index('swipes_user_action_timestamp_idx').on(table.userId, table.action, table.timestamp)
}));

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  title: text('title'),
  updatedAt: timestamp('updated_at').defaultNow()
}, (table) => ({
  userIdIdx: index('conversations_user_id_idx').on(table.userId),
  userUpdatedIdx: index('conversations_user_updated_idx').on(table.userId, table.updatedAt)
}));

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  role: text('role'),
  content: text('content'),
  timestamp: timestamp('timestamp').defaultNow()
}, (table) => ({
  conversationIdIdx: index('messages_conversation_id_idx').on(table.conversationId),
  conversationTimestampIdx: index('messages_conversation_timestamp_idx').on(table.conversationId, table.timestamp)
}));

export const movieNightRooms = pgTable('movie_night_rooms', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  hostId: text('host_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mediaType: text('media_type').notNull().default('movie'),
  filtersJson: text('filters_json'),
  deckJson: text('deck_json').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').notNull().defaultNow()
}, (table) => ({
  hostIdIdx: index('movie_night_rooms_host_id_idx').on(table.hostId),
  statusIdx: index('movie_night_rooms_status_idx').on(table.status)
}));

export const roomParticipants = pgTable('room_participants', {
  roomId: text('room_id').notNull().references(() => movieNightRooms.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  joinedAt: timestamp('joined_at').notNull().defaultNow()
}, (table) => ({
  pk: primaryKey({ columns: [table.roomId, table.userId] }),
  roomIdIdx: index('room_participants_room_id_idx').on(table.roomId),
  userIdIdx: index('room_participants_user_id_idx').on(table.userId),
  roomJoinedIdx: index('room_participants_room_joined_idx').on(table.roomId, table.joinedAt)
}));

export const roomVotes = pgTable('room_votes', {
  roomId: text('room_id').notNull().references(() => movieNightRooms.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  movieId: text('movie_id').notNull(),
  vote: text('vote').notNull(),
  votedAt: timestamp('voted_at').notNull().defaultNow()
}, (table) => ({
  pk: primaryKey({ columns: [table.roomId, table.userId, table.movieId] }),
  roomIdIdx: index('room_votes_room_id_idx').on(table.roomId),
  roomMovieIdx: index('room_votes_room_movie_idx').on(table.roomId, table.movieId)
}));
