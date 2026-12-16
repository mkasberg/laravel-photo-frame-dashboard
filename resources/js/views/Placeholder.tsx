export default function Placeholder({ name }: { name: string }) {
    return (
        <div className="s-empty serif">
            {name}
            <br />
            <i>Coming soon.</i>
        </div>
    );
}
