<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Payment;
use App\Models\Product;
use App\Models\QrCard;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\ModuleAccessService;
use App\Services\WorkflowPreviewService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class WorkflowController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        ModuleAccessService $modules,
    ): Response {
        $organization = $workspace->requireModel();
        $user = $request->user();
        $isOwner = $user instanceof User && $user->isOwnerOf($organization);
        $retailInventoryActive = $modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY);
        $counterCheckoutActive = $modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT);

        return Inertia::render('workspace/workflows/index', [
            'readiness' => [
                'has_clients' => Client::query()->exists(),
                'has_appointments' => Appointment::query()->exists(),
                'has_service_records' => ServiceRecord::query()->exists(),
                'has_payments' => Payment::query()->exists(),
                'has_catalog_items' => ServiceCatalogItem::query()->exists(),
                'has_custom_qr_cards' => QrCard::query()->where('is_default_intake', false)->exists(),
                'has_follow_ups' => ServiceRecord::query()->whereNotNull('next_follow_up_at')->exists(),
                'accepts_third_party_payers' => (bool) $organization->accepts_third_party_payers,
                'retail_inventory_active' => $retailInventoryActive,
                'counter_checkout_active' => $counterCheckoutActive,
                'has_products' => $retailInventoryActive && Product::query()->exists(),
                'has_counter_sales' => $counterCheckoutActive && CounterSale::query()->exists(),
                'online_booking_live' => OnlineBookingSetting::query()
                    ->where('organization_id', $organization->id)
                    ->where('is_enabled', true)
                    ->exists(),
                'has_online_bookings' => OnlineBookingRequest::query()
                    ->where('organization_id', $organization->id)
                    ->exists(),
                'user_role' => $isOwner ? 'owner' : 'staff',
            ],
        ]);
    }

    public function previewClient(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkflowPreviewService $previewService,
    ): Response {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        return Inertia::render(
            'workspace/clients/show',
            $previewService->clientProfilePayload($organization, $actor instanceof User ? $actor : null),
        );
    }
}
