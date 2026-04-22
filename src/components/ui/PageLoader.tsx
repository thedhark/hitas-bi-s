import PremiumLoader from './PremiumLoader';

export default function PageLoader() {
    return (
        <div className="w-full min-h-screen px-4 py-6 sm:px-6 sm:py-8 flex items-center justify-center animate-fade-in">
            <PremiumLoader text="Loading" />
        </div>
    );
}
