<?php

namespace App\Services;

use DOMAttr;
use DOMDocument;
use DOMElement;
use InvalidArgumentException;

/**
 * Strict DOMDocument allowlist sanitizer for uploaded SVG logos.
 */
final class SvgSanitizerService
{
    public const MAX_SVG_BYTES = 524288;

    public const MAX_SVG_KB = 512;

    /**
     * @var list<string>
     */
    private const ALLOWED_ELEMENTS = [
        'svg',
        'g',
        'defs',
        'title',
        'desc',
        'symbol',
        'use',
        'path',
        'circle',
        'ellipse',
        'rect',
        'line',
        'polyline',
        'polygon',
        'text',
        'tspan',
        'textpath',
        'lineargradient',
        'radialgradient',
        'stop',
        'clippath',
        'mask',
        'pattern',
        'filter',
        'feblend',
        'fecolormatrix',
        'fecomponenttransfer',
        'fecomposite',
        'feconvolvematrix',
        'fediffuselighting',
        'fedisplacementmap',
        'fedistantlight',
        'fedropshadow',
        'feflood',
        'fefunca',
        'fefuncb',
        'fefuncg',
        'fefuncr',
        'fegaussianblur',
        'femerge',
        'femergenode',
        'femorphology',
        'feoffset',
        'fepointlight',
        'fespecularlighting',
        'fespotlight',
        'fetile',
        'feturbulence',
        'style',
    ];

    /**
     * @var list<string>
     */
    private const ALLOWED_ATTRIBUTES = [
        'id',
        'class',
        'viewbox',
        'width',
        'height',
        'x',
        'y',
        'x1',
        'y1',
        'x2',
        'y2',
        'cx',
        'cy',
        'r',
        'rx',
        'ry',
        'd',
        'points',
        'fill',
        'fill-opacity',
        'fill-rule',
        'stroke',
        'stroke-width',
        'stroke-linecap',
        'stroke-linejoin',
        'stroke-miterlimit',
        'stroke-dasharray',
        'stroke-dashoffset',
        'stroke-opacity',
        'opacity',
        'transform',
        'preserveaspectratio',
        'version',
        'style',
        'offset',
        'stop-color',
        'stop-opacity',
        'gradientunits',
        'gradienttransform',
        'spreadmethod',
        'fx',
        'fy',
        'fr',
        'clip-path',
        'clip-rule',
        'mask',
        'maskunits',
        'maskcontentunits',
        'filter',
        'filterunits',
        'primitiveunits',
        'patternunits',
        'patterncontentunits',
        'patterntransform',
        'font-family',
        'font-size',
        'font-weight',
        'font-style',
        'text-anchor',
        'dominant-baseline',
        'letter-spacing',
        'word-spacing',
        'dx',
        'dy',
        'rotate',
        'textlength',
        'lengthadjust',
        'role',
        'aria-label',
        'aria-hidden',
        'focusable',
        'color',
        'display',
        'visibility',
        'overflow',
        'vector-effect',
        'shape-rendering',
        'paint-order',
        'mix-blend-mode',
        'isolation',
        'in',
        'in2',
        'result',
        'stddeviation',
        'mode',
        'type',
        'values',
        'operator',
        'k1',
        'k2',
        'k3',
        'k4',
        'flood-color',
        'flood-opacity',
        'color-interpolation-filters',
        'href',
        'xlink:href',
    ];

    public function sanitize(string $rawSvg): string
    {
        if (str_starts_with($rawSvg, "\xEF\xBB\xBF")) {
            $rawSvg = substr($rawSvg, 3);
        }

        $trimmed = trim($rawSvg);

        if ($trimmed === '') {
            throw new InvalidArgumentException('Uploaded SVG file is empty.');
        }

        if (strlen($trimmed) > self::MAX_SVG_BYTES) {
            throw new InvalidArgumentException('SVG logo must not be larger than '.self::MAX_SVG_KB.' KB.');
        }

        if (preg_match('/<!\s*ENTITY\b/i', $trimmed) === 1 || preg_match('/<!\s*DOCTYPE[^>]*\[/i', $trimmed) === 1) {
            throw new InvalidArgumentException('SVG files with XML entities or DTD subsets are not allowed.');
        }

        $cleaned = preg_replace('/<!\s*DOCTYPE\b[^>]*>/i', '', $trimmed) ?? $trimmed;
        $cleaned = preg_replace('/<\?\s*xml-stylesheet\b[^>]*\?>/i', '', $cleaned) ?? $cleaned;

        $previousUseErrors = libxml_use_internal_errors(true);
        libxml_clear_errors();

        $doc = new DOMDocument('1.0', 'UTF-8');

        try {
            $loaded = $doc->loadXML($cleaned, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
            $errors = libxml_get_errors();
            libxml_clear_errors();
        } finally {
            libxml_use_internal_errors($previousUseErrors);
        }

        if (! $loaded) {
            throw new InvalidArgumentException('Invalid or malformed SVG file.');
        }

        foreach ($errors as $error) {
            if ($error->level === LIBXML_ERR_FATAL || $error->level === LIBXML_ERR_ERROR) {
                throw new InvalidArgumentException('Invalid or malformed SVG file.');
            }
        }

        $root = $doc->documentElement;

        if (! $root instanceof DOMElement || strtolower($root->localName) !== 'svg') {
            throw new InvalidArgumentException('Uploaded SVG must have a valid <svg> root element.');
        }

        $this->sanitizeNode($root, isRoot: true);
        $this->normalizeRootElement($root);

        $serialized = $doc->saveXML($root);

        if (! is_string($serialized) || trim($serialized) === '') {
            throw new InvalidArgumentException('Failed to serialize sanitized SVG file.');
        }

        return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n".trim($serialized);
    }

    private function sanitizeNode(DOMElement $element, bool $isRoot = false): void
    {
        $tagName = strtolower($element->localName);

        if ($tagName === 'style') {
            $sanitizedCss = $this->sanitizeStyleContent($element->textContent);

            if ($sanitizedCss === null) {
                $element->parentNode?->removeChild($element);

                return;
            }

            while ($element->firstChild !== null) {
                $element->removeChild($element->firstChild);
            }

            $element->appendChild($element->ownerDocument->createTextNode($sanitizedCss));
        }

        $this->sanitizeAttributes($element, $isRoot);

        $children = [];

        foreach ($element->childNodes as $child) {
            $children[] = $child;
        }

        foreach ($children as $child) {
            if ($child->nodeType === XML_PI_NODE
                || $child->nodeType === XML_COMMENT_NODE
                || $child->nodeType === XML_DOCUMENT_TYPE_NODE
                || $child->nodeType === XML_ENTITY_REF_NODE) {
                $element->removeChild($child);

                continue;
            }

            if ($child instanceof DOMElement) {
                $childTag = strtolower($child->localName);

                if (! in_array($childTag, self::ALLOWED_ELEMENTS, true)) {
                    $element->removeChild($child);

                    continue;
                }

                $this->sanitizeNode($child);
            } elseif ($child->nodeType !== XML_TEXT_NODE && $child->nodeType !== XML_CDATA_SECTION_NODE) {
                $element->removeChild($child);
            }
        }
    }

    private function sanitizeAttributes(DOMElement $element, bool $isRoot = false): void
    {
        $toRemove = [];

        /** @var DOMAttr $attr */
        foreach ($element->attributes as $attr) {
            $fullName = strtolower($attr->nodeName);
            $localName = strtolower($attr->localName);

            if ($isRoot && ($fullName === 'xmlns' || str_starts_with($fullName, 'xmlns:'))) {
                if ($fullName === 'xmlns' && $attr->nodeValue !== 'http://www.w3.org/2000/svg') {
                    $toRemove[] = $attr;
                } elseif ($fullName === 'xmlns:xlink' && $attr->nodeValue !== 'http://www.w3.org/1999/xlink') {
                    $toRemove[] = $attr;
                } elseif ($fullName !== 'xmlns' && $fullName !== 'xmlns:xlink') {
                    $toRemove[] = $attr;
                }

                continue;
            }

            if (str_starts_with($fullName, 'on') || str_starts_with($localName, 'on')) {
                $toRemove[] = $attr;

                continue;
            }

            $allowedKey = in_array($fullName, self::ALLOWED_ATTRIBUTES, true)
                ? $fullName
                : (in_array($localName, self::ALLOWED_ATTRIBUTES, true) ? $localName : null);

            if ($allowedKey === null) {
                $toRemove[] = $attr;

                continue;
            }

            $value = (string) $attr->nodeValue;

            if ($fullName === 'href' || $fullName === 'xlink:href' || $localName === 'href') {
                if (preg_match('/^#[A-Za-z_][A-Za-z0-9_.:-]*$/', trim($value)) !== 1) {
                    $toRemove[] = $attr;
                }

                continue;
            }

            if (! $this->isSafeAttributeValue($value)) {
                $toRemove[] = $attr;
            }
        }

        foreach ($toRemove as $attr) {
            $element->removeAttributeNode($attr);
        }
    }

    private function isSafeAttributeValue(string $value): bool
    {
        $decoded = html_entity_decode($value, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $normalized = strtolower(preg_replace('/[\x00-\x20\x7F]+/', '', $decoded) ?? $decoded);

        if (str_contains($normalized, 'javascript:')
            || str_contains($normalized, 'vbscript:')
            || str_contains($normalized, 'data:')
            || str_contains($normalized, 'expression(')
            || str_contains($normalized, '@import')
            || str_contains($normalized, 'behavior:')
            || str_contains($normalized, '-moz-binding:')) {
            return false;
        }

        if (preg_match_all('/url\s*\(\s*([^)]*)\s*\)/i', $decoded, $matches) > 0) {
            foreach ($matches[1] as $rawTarget) {
                $target = trim($rawTarget, " \t\n\r\0\x0B\"'");

                if (preg_match('/^#[A-Za-z_][A-Za-z0-9_.:-]*$/', $target) !== 1) {
                    return false;
                }
            }
        }

        return true;
    }

    private function sanitizeStyleContent(string $css): ?string
    {
        $cleaned = preg_replace('/\/\*.*?\*\//s', '', $css) ?? $css;
        $cleaned = preg_replace('/@import\b[^;]*;?/i', '', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/expression\s*\([^)]*\)/i', '', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/behavior\s*:[^;}]*/i', '', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/-moz-binding\s*:[^;}]*/i', '', $cleaned) ?? $cleaned;

        $cleaned = preg_replace_callback('/url\s*\(\s*([^)]*)\s*\)/i', static function (array $match): string {
            $target = trim($match[1], " \t\n\r\0\x0B\"'");

            if (preg_match('/^#[A-Za-z_][A-Za-z0-9_.:-]*$/', $target) === 1) {
                return "url({$target})";
            }

            return 'none';
        }, $cleaned) ?? $cleaned;

        $decoded = html_entity_decode($cleaned, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $compact = strtolower(preg_replace('/[\x00-\x20\x7F]+/', '', $decoded) ?? $decoded);

        if (str_contains($compact, 'javascript:')
            || str_contains($compact, 'vbscript:')
            || str_contains($compact, 'data:')
            || str_contains($compact, '@import')
            || str_contains($compact, 'expression(')) {
            return null;
        }

        return trim($cleaned);
    }

    private function normalizeRootElement(DOMElement $root): void
    {
        if ($root->getAttribute('xmlns') !== 'http://www.w3.org/2000/svg') {
            $root->setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }

        $viewBox = $root->getAttribute('viewBox');

        if (preg_match('/^\s*-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?[\s,]+\d+(?:\.\d+)?[\s,]+\d+(?:\.\d+)?\s*$/', $viewBox) === 1) {
            return;
        }

        $width = $this->parsePositiveDimension($root->getAttribute('width'));
        $height = $this->parsePositiveDimension($root->getAttribute('height'));

        if ($width !== null && $height !== null) {
            $root->setAttribute('viewBox', "0 0 {$width} {$height}");

            return;
        }

        $root->setAttribute('viewBox', '0 0 100 100');
    }

    private function parsePositiveDimension(string $raw): ?string
    {
        $trimmed = trim($raw);

        if (preg_match('/^(\d+(?:\.\d+)?)(?:px)?$/i', $trimmed, $matches) !== 1) {
            return null;
        }

        $value = (float) $matches[1];

        if ($value <= 0) {
            return null;
        }

        return rtrim(rtrim(number_format($value, 4, '.', ''), '0'), '.');
    }
}
