<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class HandlePublicTrialCors
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $configuredOrigins = config('folix.trial.allowed_origins', []);
        $allowedOrigins = [];

        if (is_array($configuredOrigins)) {
            foreach ($configuredOrigins as $configuredOrigin) {
                if (is_string($configuredOrigin)) {
                    $normalized = rtrim(strtolower(trim($configuredOrigin)), '/');
                    if ($normalized !== '') {
                        $allowedOrigins[] = $normalized;
                    }
                }
            }
        }

        $origin = $request->headers->get('Origin');
        $normalizedOrigin = is_string($origin) ? rtrim(strtolower(trim($origin)), '/') : '';
        $isAllowed = $normalizedOrigin !== '' && in_array($normalizedOrigin, $allowedOrigins, true);

        if ($request->isMethod('OPTIONS')) {
            $response = response('', 204);
            $this->appendVaryOrigin($response);

            if ($isAllowed) {
                $response->headers->set('Access-Control-Allow-Origin', $origin);
                $response->headers->set('Access-Control-Allow-Methods', 'POST, OPTIONS');
                $response->headers->set('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Requested-With');
                $response->headers->set('Access-Control-Max-Age', '600');
            }

            return $response;
        }

        $response = $next($request);
        $this->appendVaryOrigin($response);

        if ($isAllowed) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Access-Control-Allow-Methods', 'POST, OPTIONS');
            $response->headers->set('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Requested-With');
        }

        return $response;
    }

    private function appendVaryOrigin(Response $response): void
    {
        $existing = $response->headers->get('Vary');

        if (! is_string($existing) || trim($existing) === '') {
            $response->headers->set('Vary', 'Origin');

            return;
        }

        $values = array_map(static fn (string $v): string => strtolower(trim($v)), explode(',', $existing));

        if (! in_array('origin', $values, true)) {
            $response->headers->set('Vary', $existing.', Origin');
        }
    }
}
