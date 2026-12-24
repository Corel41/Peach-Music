import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

final playbackUrlRepositoryProvider = Provider<PlaybackUrlRepository>(
  (ref) => PlaybackUrlRepository(Supabase.instance.client),
);

/// The track is not published or has no ready asset.
class TrackNotAvailableException implements Exception {
  const TrackNotAvailableException([this.message = 'This track is not ready to play']);

  final String message;

  @override
  String toString() => message;
}

class PlaybackUrlException implements Exception {
  const PlaybackUrlException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Gets a short-lived signed URL from the playback-url Edge Function.
/// URLs are never cached beyond the current play.
class PlaybackUrlRepository {
  PlaybackUrlRepository(this._client);

  final SupabaseClient _client;

  Future<String> getPlaybackUrl(String songId) async {
    try {
      final response = await _client.functions.invoke(
        'playback-url',
        body: {'song_id': songId},
      );
      final data = response.data;
      final url = data is Map ? data['url'] : null;
      if (url is! String || url.isEmpty) throw const TrackNotAvailableException();
      return url;
    } on FunctionException catch (error) {
      if (error.status == 404) throw const TrackNotAvailableException();
      throw const PlaybackUrlException('Could not prepare playback. Try again.');
    }
  }
}
