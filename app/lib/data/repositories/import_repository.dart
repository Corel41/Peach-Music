import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/import_track.dart';

final importRepositoryProvider = Provider<ImportRepository>(
  (ref) => ImportRepository(Supabase.instance.client),
);

class ImportException implements Exception {
  const ImportException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Reads YouTube song lists and finds matching Audius tracks.
/// No audio passes through these calls.
class ImportRepository {
  ImportRepository(this._client);

  final SupabaseClient _client;

  Future<ImportPlaylist> fetchLink(String link) async {
    try {
      final response = await _client.functions.invoke(
        'import-playlist',
        body: {'url': link.trim()},
      );
      final data = response.data;
      if (data is! Map) throw const ImportException('Could not read this link');
      return ImportPlaylist.fromJson(Map<String, dynamic>.from(data));
    } on FunctionException catch (error) {
      throw ImportException(_messageFor(error, importing: true));
    } catch (_) {
      throw const ImportException('Could not reach Peach Music. Check your connection and try again.');
    }
  }

  /// Returns the best public, downloadable Audius match, or null.
  Future<AudiusMatch?> findOnAudius({
    required String title,
    required String artist,
    int? durationMs,
  }) async {
    try {
      final response = await _client.functions.invoke(
        'audius-find',
        body: {
          'title': title,
          'artist': artist,
          if (durationMs != null && durationMs > 0) 'duration_ms': durationMs,
        },
      );
      final data = response.data;
      if (data is! Map) return null;
      final match = data['match'];
      if (match is! Map) return null;
      final parsed = AudiusMatch.fromJson(Map<String, dynamic>.from(match));
      return parsed.sourceUrl.isEmpty ? null : parsed;
    } on FunctionException catch (error) {
      if (error.status == 503) {
        throw const ImportException('Adding new tracks is not available right now');
      }
      throw const ImportException('Could not check Audius right now. Try again.');
    } catch (_) {
      throw const ImportException('Could not check Audius right now. Try again.');
    }
  }

  String _messageFor(FunctionException error, {required bool importing}) {
    if (importing) {
      switch (error.status) {
        case 400:
          return 'That is not a YouTube playlist or video link.';
        case 401:
          return 'Sign in to import a playlist.';
        case 422:
          return 'This playlist has no songs Peach can read. It may be private or empty.';
        case 502:
        case 503:
          return 'YouTube did not answer. Try again in a moment.';
        case 429:
          return 'Too many imports right now. Wait a moment and try again.';
        default:
          return 'Could not read this link. Try again.';
      }
    }
    return 'Could not check Audius right now. Try again.';
  }
}
