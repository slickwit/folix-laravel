<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Client;
use App\Models\User;

class ClientPolicy
{
    public function view(User $user, Client $client): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $client->organization_id);
    }

    public function viewAttachments(User $user, Client $client): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $client->organization_id);
    }

    public function uploadAttachment(User $user, Client $client): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $client->organization_id);
    }

    public function deleteAttachment(User $user, Client $client): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::AttachmentsDelete, $client->organization_id);
    }
}
