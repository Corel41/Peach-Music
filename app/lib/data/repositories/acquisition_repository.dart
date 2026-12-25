import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/acquisition_job.dart';
import '../models/acquisition_request.dart';

final acquisitionRepositoryProvider = Provider<AcquisitionRepository>(
  (ref) => AcquisitionRepository(Supabase.instance.client),
);

/// Result of POST /functions/v1/request-acquisition.
class AcquisitionRequestResult {
  const AcquisitionRequestResult({
    this.jobId,
    required this.status,
    this.songId,
    this.isNewJob = false,
  });

  final String? jobId;
  final AcquisitionStatus status;
  final String? songId;
  final bool isNewJob;

  factory AcquisitionRequestResult.fromJson(Map<String, dynamic> json) {
    return AcquisitionRequestResult(
      jobId: json['job_id'] as String?,
      status: AcquisitionStatus.fromString((json['status'] as String?) ?? 'pending'),
      songId: json['song_id'] as String?,
      isNewJob: json['is_new_job'] as bool? ?? false,
    );
  }
}

class AcquisitionException implements Exception {
  const AcquisitionException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Requests acquisitions and watches a job through Supabase Realtime.
class AcquisitionRepository {
  AcquisitionRepository(this._client);

  final SupabaseClient _client;

  Future<AcquisitionRequestResult> request({
    required String recordingKey,
    required String sourceUrl,
    required Map<String, dynamic> sourceMetadata,
  }) async {
    try {
      final response = await _client.functions.invoke(
        'request-acquisition',
        body: {
          'recording_key': recordingKey,
          'source_url': sourceUrl,
          'source_metadata': sourceMetadata,
        },
      );
      final data = response.data;
      if (data is! Map) throw const AcquisitionException('Could not request this track');
      return AcquisitionRequestResult.fromJson(Map<String, dynamic>.from(data));
    } on FunctionException catch (error) {
      throw AcquisitionException(_messageFor(error));
    }
  }

  /// The signed-in user's acquisition requests, newest first.
  Future<List<MyRequest>> myRequests({int limit = 50}) async {
    final rows = await _client.rpc('my_acquisition_requests', params: {'p_limit': limit});
    if (rows is! List) return const [];
    return rows
        .whereType<Map>()
        .map((row) => MyRequest.fromRow(Map<String, dynamic>.from(row)))
        .toList();
  }

  /// Emits the job row each time it changes. One active job exists per recording.
  Stream<AcquisitionJob> watchJob(String jobId) {
    return _client
        .from('acquisition_jobs')
        .stream(primaryKey: ['id'])
        .eq('id', jobId)
        .map((rows) => AcquisitionJob.fromRow(Map<String, dynamic>.from(rows.first)));
  }

  String _messageFor(FunctionException error) {
    if (error.status == 503) return 'Requesting new tracks is not available right now';
    if (error.status == 403) return 'You cannot request this track';
    if (error.status == 400) return 'This track cannot be requested';
    return 'Could not request this track';
  }
}
