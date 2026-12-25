import 'package:dio/dio.dart';
import 'package:connectivity_plus/connectivity_plus.dart';

/// Information about a newer release.
class ReleaseInfo {
  final String version;
  final String title;
  final String body;
  final String url;

  /// Direct link to the Android APK, when the release has one.
  final String? apkUrl;

  ReleaseInfo({
    required this.version,
    required this.title,
    required this.body,
    required this.url,
    this.apkUrl,
  });
}

/// Result of an update check.
enum UpdateCheckResult {
  noUpdate,
  updateAvailable,
  error,
}

/// Wrapper that carries the result and optional release info.
class UpdateCheckResultWithInfo {
  final UpdateCheckResult result;
  final ReleaseInfo? info;

  UpdateCheckResultWithInfo({required this.result, this.info});
}

/// Compares two dotted versions such as "0.0.08" and "0.0.10".
/// Returns a negative number when [a] is older, zero when equal, positive
/// when newer. Text after "-" or "+" (pre-release or build) is ignored.
int compareVersions(String a, String b) {
  List<int> parts(String v) {
    final core = v.split('+').first.split('-').first;
    return core.split('.').map((p) => int.tryParse(p.trim()) ?? 0).toList();
  }

  final pa = parts(a);
  final pb = parts(b);
  final length = pa.length > pb.length ? pa.length : pb.length;
  for (var i = 0; i < length; i++) {
    final x = i < pa.length ? pa[i] : 0;
    final y = i < pb.length ? pb[i] : 0;
    if (x != y) return x.compareTo(y);
  }
  return 0;
}

/// Checks GitHub for a newer release and compares with the installed version.
Future<UpdateCheckResultWithInfo> checkForUpdate({
  required Dio dio,
  required String currentVersion,
}) async {
  // Return early if offline.
  final connectivityResult = await Connectivity().checkConnectivity();
  if (connectivityResult.contains(ConnectivityResult.none)) {
    return UpdateCheckResultWithInfo(result: UpdateCheckResult.noUpdate);
  }

  try {
    // Fetch latest release from the GitHub public API.
    final response = await dio.get(
      'https://api.github.com/repos/Corel41/Peach-Music/releases/latest',
      options: Options(
        headers: {
          'User-Agent': 'PeachMusic',
          'Accept': 'application/vnd.github+json',
        },
        receiveTimeout: const Duration(seconds: 10),
        sendTimeout: const Duration(seconds: 10),
      ),
    );

    if (response.statusCode != 200 || response.data is! Map) {
      return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
    }

    final data = response.data as Map;
    final tagName = data['tag_name']?.toString() ?? '';
    final title = data['name']?.toString() ?? '';
    final body = data['body']?.toString() ?? '';
    final pageUrl = data['html_url']?.toString() ?? '';

    // Strip the 'v' prefix if present for comparison.
    final latestVersion = tagName.startsWith('v') ? tagName.substring(1) : tagName;
    if (latestVersion.isEmpty) {
      return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
    }

    if (compareVersions(currentVersion, latestVersion) >= 0) {
      // Installed version is same or newer than latest.
      return UpdateCheckResultWithInfo(result: UpdateCheckResult.noUpdate);
    }

    String? apkUrl;
    final assets = data['assets'];
    if (assets is List) {
      for (final asset in assets) {
        if (asset is Map && (asset['name']?.toString() ?? '').toLowerCase().endsWith('.apk')) {
          final url = asset['browser_download_url']?.toString() ?? '';
          if (url.isNotEmpty) {
            apkUrl = url;
            break;
          }
        }
      }
    }

    final url = pageUrl.isNotEmpty
        ? pageUrl
        : 'https://github.com/Corel41/Peach-Music/releases/tag/$tagName';

    final releaseInfo = ReleaseInfo(
      version: latestVersion,
      title: title,
      body: body,
      url: url,
      apkUrl: apkUrl,
    );

    return UpdateCheckResultWithInfo(
      result: UpdateCheckResult.updateAvailable,
      info: releaseInfo,
    );
  } on DioException {
    return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
  } catch (_) {
    return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
  }
}
