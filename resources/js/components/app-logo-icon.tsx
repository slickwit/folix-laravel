import type { SVGAttributes } from 'react';

export default function AppLogoIcon(props: SVGAttributes<SVGElement>) {
    return (
        <svg
            {...props}
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
        >
            <path d="M30.5 10H55.5L50 21H25L30.5 10Z" fill="#10B981" />
            <path
                d="M22 27H45L39.5 38H28L20 54H8.5L22 27Z"
                fill="#059669"
            />
        </svg>
    );
}
