import React from 'react';

interface PremiumLoaderProps {
    text?: string;
}

const PremiumLoader: React.FC<PremiumLoaderProps> = ({ text = 'Loading' }) => {
    const safeText = text?.trim() || 'Loading';

    return (
        <div className="loader-3d-wrapper" role="status" aria-live="polite" aria-label={safeText}>
            <div className="loader-3d-scene" aria-hidden="true">
                <div className="loader-3d-logo-circle">
                    <div className="loader-3d-logo-bar loader-3d-bar-left" />
                    <div className="loader-3d-logo-bar loader-3d-bar-center" />
                    <div className="loader-3d-logo-bar loader-3d-bar-right" />
                </div>
            </div>
            <p className="loader-3d-text">
                {safeText}
            </p>
        </div>
    );
};

export default React.memo(PremiumLoader);
