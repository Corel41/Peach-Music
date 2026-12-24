import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:connectivity_plus/connectivity_plus.dart';

/// Information about a newer release.
class ReleaseInfo {
  final String version;
  final String title;
  final String body;
  final String url;

  ReleaseInfo({
    required this.version,
    required this.title,
    required this.body,
    required this.url,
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

/// Checks GitHub for a newer release and compares with the installed version.
Future<UpdateCheckResultWithInfo> checkForUpdate({
  required Dio dio,
  required SharedPreferences prefs,
  required String currentVersion,
}) async {
  // Return early if offline.
  final connectivityResult = await Connectivity().checkConnectivity();
  if (connectivityResult.contains(ConnectivityResult.none)) {
    return UpdateCheckResultWithInfo(result: UpdateCheckResult.noUpdate);
  }

  try {
    // Fetch latest release from GitHub public API (no auth needed for public repos).
    final response = await dio.get(
      'https://api.github.com/repos/Corel41/Peach-Music/releases/latest',
      options: Options(
        headers: {
          'User-Agent': 'PeachMusic',
          'Accept': 'application/vnd.github+json',
        },
      ),
    );

    if (response.statusCode != 200) {
      return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
    }

    final data = response.data;
    final tagName = data['tag_name']?.toString() ?? '';
    final title = data['name']?.toString() ?? '';
    final body = data['body']?.toString() ?? '';

    // Strip the 'v' prefix if present for comparison.
    final latestVersion = tagName.startsWith('v') ? tagName.substring(1) : tagName;

    // Compare versions: simple string comparison works for semver like 0.0.01, 0.0.02, etc.
    final compare = currentVersion.compareTo(latestVersion);

    // Store the checked version so we don't check again on every launch.
    await prefs.setString('last_checked_version', currentVersion);

    if (compare >= 0) {
      // Installed version is same or newer than latest.
      return UpdateCheckResultWithInfo(result: UpdateCheckResult.noUpdate);
    }

    // A newer release exists.
    final url = data['tarball_url']?.toString() ?? '';

    final releaseInfo = ReleaseInfo(
      version: latestVersion,
      title: title,
      body: body,
      url: url,
    );

    return UpdateCheckResultWithInfo(
      result: UpdateCheckResult.updateAvailable,
      info: releaseInfo,
    );
  } on DioException {
    return UpdateCheckResultWithInfo(result: UpdateCheckResult.error);
  }
}