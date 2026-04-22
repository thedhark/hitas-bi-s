import React from 'react';

interface PremiumLoaderProps {
    text?: string;
}

const PremiumLoader: React.FC<PremiumLoaderProps> = ({ text = 'Loading' }) => {
    return (
        <div className="loader-v2-container" aria-label={text}>
            <div className="loader-v2-dots-wrapper">
                <div className="loader-v2-dot v2-dot-1" />
                <div className="loader-v2-dot v2-dot-2" />
                <div className="loader-v2-dot v2-dot-3" />
            </div>
            <p className="loader-v2-text">
                {text}
            </p>
        </div>
    );
};

export default PremiumLoader;
