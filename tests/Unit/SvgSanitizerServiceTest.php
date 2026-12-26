<?php

namespace Tests\Unit;

use App\Services\SvgSanitizerService;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

class SvgSanitizerServiceTest extends TestCase
{
    public function test_valid_svg_is_preserved_and_normalized(): void
    {
        $sanitizer = new SvgSanitizerService;
        $raw = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">'
            .'<defs><linearGradient id="g"><stop offset="0%" stop-color="#0f766e"/></linearGradient></defs>'
            .'<circle cx="40" cy="40" r="30" fill="url(#g)"/>'
            .'<use href="#g"/>'
            .'<style>.cls{fill:#111;}</style>'
            .'</svg>';

        $clean = $sanitizer->sanitize($raw);

        $this->assertStringStartsWith('<?xml version="1.0" encoding="UTF-8"?>', $clean);
        $this->assertStringContainsString('xmlns="http://www.w3.org/2000/svg"', $clean);
        $this->assertStringContainsString('viewBox="0 0 120 80"', $clean);
        $this->assertStringContainsString('<circle', $clean);
        $this->assertStringContainsString('fill="url(#g)"', $clean);
        $this->assertStringContainsString('href="#g"', $clean);
        $this->assertStringContainsString('.cls{fill:#111;}', $clean);
    }

    public function test_strips_dangerous_elements_attributes_and_external_references(): void
    {
        $sanitizer = new SvgSanitizerService;
        $malicious = '<?xml version="1.0"?>'
            .'<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
            .'<?xml-stylesheet type="text/xsl" href="https://evil.test/x.xsl"?>'
            .'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="alert(1)">'
            .'<script>alert(1)</script>'
            .'<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">bad</div></foreignObject>'
            .'<iframe src="https://evil.test"/>'
            .'<object data="https://evil.test"/>'
            .'<embed src="https://evil.test"/>'
            .'<audio src="x"/><video src="x"/>'
            .'<animate attributeName="x" from="0" to="10"/>'
            .'<set attributeName="x" to="1"/>'
            .'<style>@import url(https://evil.test/a.css); .ok{fill:#000;background:url(https://evil.test/bg.png);}</style>'
            .'<path d="M0 0h10v10H0z" onclick="alert(2)" style="background:url(https://evil.test/p.png)"/>'
            .'<use href="javascript:alert(3)"/>'
            .'<use xlink:href="https://evil.test/sprite.svg#icon"/>'
            .'<circle cx="12" cy="12" r="5" fill="#0f766e"/>'
            .'</svg>';

        $clean = $sanitizer->sanitize($malicious);

        $this->assertStringNotContainsString('<script', $clean);
        $this->assertStringNotContainsString('onload', $clean);
        $this->assertStringNotContainsString('onclick', $clean);
        $this->assertStringNotContainsString('<foreignObject', $clean);
        $this->assertStringNotContainsString('<iframe', $clean);
        $this->assertStringNotContainsString('<object', $clean);
        $this->assertStringNotContainsString('<embed', $clean);
        $this->assertStringNotContainsString('<audio', $clean);
        $this->assertStringNotContainsString('<video', $clean);
        $this->assertStringNotContainsString('<animate', $clean);
        $this->assertStringNotContainsString('<set', $clean);
        $this->assertStringNotContainsString('javascript:', $clean);
        $this->assertStringNotContainsString('evil.test', $clean);
        $this->assertStringNotContainsString('@import', $clean);
        $this->assertStringNotContainsString('<!DOCTYPE', $clean);
        $this->assertStringNotContainsString('xml-stylesheet', $clean);
        $this->assertStringContainsString('<circle cx="12" cy="12" r="5" fill="#0f766e"/>', $clean);
        $this->assertStringContainsString('.ok{fill:#000;background:none;}', $clean);
    }

    public function test_rejects_xxe_malformed_xml_non_svg_root_and_oversized_input(): void
    {
        $sanitizer = new SvgSanitizerService;

        foreach ([
            '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
            '<html><body>not svg</body></html>',
            '<svg><unclosed></svg>',
            '',
            '<svg viewBox="0 0 10 10">'.str_repeat(' ', SvgSanitizerService::MAX_SVG_BYTES + 10).'</svg>',
        ] as $invalid) {
            try {
                $sanitizer->sanitize($invalid);
                $this->fail('Expected InvalidArgumentException for invalid SVG input.');
            } catch (InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }
}
