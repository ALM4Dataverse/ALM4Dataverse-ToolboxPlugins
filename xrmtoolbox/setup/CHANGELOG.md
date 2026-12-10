# Changelog

All notable public changes are recorded here. The project follows
[Semantic Versioning](https://semver.org/).

## 1.5.2

- Show the corrected tool author (Rob Wood and ALM4Dataverse project contributors) in the
  XrmToolBox Tools tab.
- Add the tools-list screenshot and documentation links.

## 1.5.1

- Add the XrmToolBox companion for the ALM Setup and Dashboard tool.
- Reuse the shared React launcher in WebView2 and the released .NET 10 setup worker.
- Open without a Dataverse connection using XrmToolBox's `INoConnectionRequired` marker.
- Persist saved targets and the last plan through XrmToolBox's settings manager.
- Allow a private NuGet v3 or local-folder worker source from the tool settings or
  `ALM4D_WORKER_NUGET_SOURCE`.
- Add Windows CI, package validation and a NuGet trusted-publishing release job.
- Add a local private-feed end-to-end harness for XrmToolBox.

