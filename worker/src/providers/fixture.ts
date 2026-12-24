// Test-only acquisition provider. Never enabled in production (createProvider
// refuses it unless NODE_ENV=test).

import {
  ProviderError,
  type AcquisitionProvider,
  type DownloadResult,
  type ProviderState,
  type SubmitInput,
} from "./provider.ts";

export interface FixtureJob {
  state: "in_progress" | "ready" | "failed";
  // Number of leading poll calls that return in_progress before the state applies.
  progressPolls?: number;
  bytes?: Uint8Array;
  contentType?: string;
  code?: string;
  detail?: string;
  downloadUrl?: string;
  failSubmit?: boolean;
}

interface ProviderJob extends FixtureJob {
  downloadUrl: string;
  polls: number;
}

export class FixtureProvider implements AcquisitionProvider {
  readonly slug = "fixture";
  readonly allowedHosts = ["fixture.local"];
  readonly calls = { submit: 0, poll: 0, download: 0 };

  private readonly manifest: Map<string, FixtureJob>;
  private readonly providerJobs = new Map<string, ProviderJob>();
  private readonly downloads = new Map<string, { bytes: Uint8Array; contentType: string }>();
  private counter = 0;

  constructor(manifest: Record<string, FixtureJob> | Map<string, FixtureJob> = {}) {
    this.manifest = manifest instanceof Map ? new Map(manifest) : new Map(Object.entries(manifest));
  }

  async submit(input: SubmitInput): Promise<{ providerJobId: string }> {
    this.calls.submit++;
    const job = this.manifest.get(input.sourceUrl);
    if (job?.failSubmit) {
      throw new ProviderError("fixture_submit_failed", "fixture submit failure");
    }
    this.counter++;
    const id = `fixture-${this.counter}`;
    if (job) {
      const downloadUrl = job.downloadUrl ?? `fixture://download/${id}`;
      this.providerJobs.set(id, { ...job, downloadUrl, polls: 0 });
      this.downloads.set(downloadUrl, {
        bytes: job.bytes ?? new Uint8Array(),
        contentType: job.contentType ?? "audio/mpeg",
      });
    }
    return { providerJobId: id };
  }

  async poll(providerJobId: string): Promise<ProviderState> {
    this.calls.poll++;
    const job = this.providerJobs.get(providerJobId);
    if (!job) {
      return { state: "failed", code: "not_found", detail: "unknown fixture job" };
    }
    job.polls++;
    if (job.state === "in_progress" || job.polls <= (job.progressPolls ?? 0)) {
      return { state: "in_progress" };
    }
    if (job.state === "failed") {
      return {
        state: "failed",
        code: job.code ?? "fixture_failed",
        detail: job.detail ?? "fixture job failed",
      };
    }
    return { state: "ready", downloadUrl: job.downloadUrl };
  }

  async download(downloadUrl: string, signal?: AbortSignal): Promise<DownloadResult> {
    this.calls.download++;
    if (signal?.aborted) {
      throw new ProviderError("download_aborted", "download aborted");
    }
    const file = this.downloads.get(downloadUrl);
    if (!file) {
      throw new ProviderError("not_found", "unknown fixture download URL");
    }
    const bytes = file.bytes;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    return { stream, contentType: file.contentType };
  }
}
