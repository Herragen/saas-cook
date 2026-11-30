# Project management

The Projects dashboard searches authorized records, hides archived Projects by default, and provides actions to disable, archive, and delete. Project details offer Settings and Activity. A Project manager can change the name, description, and hostname claims together at the current version. Editors with update access can still change the name and description. The dashboard suggests URL names when creating Projects and organizations.

Migration `0032_project_management` adds the inactive status and optional hostname claims. Existing Projects and API or bulk callers can omit hostnames. Claims are unique per organization among non-deleted Projects. Deletion releases the claims, and restoration conflicts if another Project has since claimed a hostname. Apply the migration before deploying the updated applications.

The project-files and dashboard notification panels were removed. File upload, verification, and download remain available through the Project Files API. The notification API and account preferences remain available.
