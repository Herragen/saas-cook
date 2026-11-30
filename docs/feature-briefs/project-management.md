# Project management

The Projects dashboard searches authorized records, hides archived Projects by default, and provides actions to disable, archive, and delete. Project details offer Settings and Activity. Users with Project update access can change the name and description at the current version. The dashboard suggests URL names when creating Projects and organizations.

Migration `0032_project_management` adds the inactive Project status. The unreleased development migration was revised to omit Project hostname storage. Development installations with the earlier draft must recreate their disposable databases. Project Settings uses the existing Project update endpoint for name and description edits.

The project-files and dashboard notification panels were removed. File upload, verification, and download remain available through the Project Files API. The notification API and account preferences remain available.
