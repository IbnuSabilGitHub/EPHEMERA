/**
 * Create a DOM element with given tag, attributes, and children.
 * @param {string} tag - HTML tag name (e.g., 'div', 'button', 'input')
 * @param {Object} attrs - Attributes and properties to apply (e.g., { class: 'btn', id: 'my-btn' })
 * @param {...(HTMLElement|string)} children - Child elements or text nodes
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, ...children) {
    const element = document.createElement(tag);

    for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith('on') && typeof value === 'function') {
            // Event listener (e.g., onClick: () => ...)
            const eventName = key.substring(2).toLowerCase();
            element.addEventListener(eventName, value);
        } else if (key === 'className' || key === 'class') {
            element.className = value;
        } else if (key === 'dataset') {
            for (const [dataKey, dataValue] of Object.entries(value)) {
                element.dataset[dataKey] = dataValue;
            }
        } else if (key in element) {
            // Direct property assignment (e.g., value, checked, disabled)
            element[key] = value;
        } else {
            // Fallback for custom attributes
            element.setAttribute(key, value);
        }
    }

    for (const child of children) {
        if (child == null) continue; // Skip null/undefined
        if (typeof child === 'string' || typeof child === 'number') {
            element.appendChild(document.createTextNode(String(child)));
        } else if (child instanceof Node) {
            element.appendChild(child);
        }
    }

    return element;
}
